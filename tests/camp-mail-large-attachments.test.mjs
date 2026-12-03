import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import * as policy from "../lib/camp-mail-attachment-policy.ts";
import * as cfg from "../lib/camp-supabase-public.ts";

function load(path,deps,deno){
 const src=readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports","Deno",code)(name=>{assert.ok(Object.hasOwn(deps,name),name);return deps[name];},mod,mod.exports,deno);
 return mod.exports;
}
const errors=load("lib/camp-mail-attachment-server.ts",{"./camp-mail-attachment-policy":policy});
const {readCampMailStagedFiles}=load("lib/camp-mail-staged-files.ts",{
 "./camp-mail-attachment-policy":policy,"./camp-supabase-public":cfg,"./camp-mail-attachment-server":errors,
});
const owner="11111111-1111-4111-a111-111111111111",request="22222222-2222-4222-a222-222222222222",id="33333333-3333-4333-a333-333333333333";
const token="fixture."+Buffer.from(JSON.stringify({sub:owner})).toString("base64url")+".fixture";
test("25 MB staged file is read using the same admin token and sent as actual bytes",async()=>{
 const bytes=Buffer.alloc(25_000_000,17), ref={id,filename:"Sample.pdf",size:bytes.length};
 const [file]=await readCampMailStagedFiles([ref],request,token,async(url,options)=>{
   assert.equal(url,cfg.SUPABASE_URL+"/storage/v1/object/authenticated/camp-mail-outgoing/"+owner+"/"+request+"/"+id+".pdf");
   assert.equal(options.headers.Authorization,"Bearer "+token);
   assert.equal(options.redirect,"error");
   return new Response(bytes);
 });
 assert.equal(file.filename,"Sample.pdf");
 assert.equal(file.contentType,"application/pdf");
 assert.deepEqual(Buffer.from(file.content,"base64"),bytes);
 // Allow for MIME line breaks and a generous envelope margin below Resend’s 40 MB limit.
 const wireBytes=file.content.length+2*Math.ceil(file.content.length/76)+100_000;
 assert.ok(wireBytes<40_000_000);
});
test("sizes, duplicate IDs, link references and inaccessible files fail closed",async()=>{
 const okay={id,filename:"sample.png",size:10}, never=()=>assert.fail("No storage access allowed");
 for(const refs of [[{...okay,size:policy.maxCampMailAttachmentBytes+1}],[okay,okay],[{...okay,id:"https://example.org/"}],[{...okay,filename:"../../sample.png"}]]){
   await assert.rejects(readCampMailStagedFiles(refs,request,token,never));
 }
 await assert.rejects(readCampMailStagedFiles([okay],request,"invalid",never),err=>err.status===401);
 await assert.rejects(readCampMailStagedFiles([okay],request,token,async()=>new Response("forbidden",{status:403})));
 await assert.rejects(readCampMailStagedFiles([okay],request,token,async()=>new Response(new Uint8Array(11))),err=>err.status===413);
 await assert.rejects(readCampMailStagedFiles([okay],request,token,async()=>new Response(new Uint8Array(9))));
});
test("inbound API keeps its small request limit; raw large uploads must use private staging",()=>{
 const inline=Buffer.alloc(4*2**20).toString("base64");
 assert.throws(()=>errors.validateCampMailAttachments([{filename:"example.pdf",content:inline}]),/uploaded first/);
 assert.ok(errors.maxCampMailRequestBytes<4_500_000);
 const sql=readFileSync(new URL("../supabase/migrations/20261203020000_camp_private_outgoing_mail_uploads.sql",import.meta.url),"utf8");
 assert.match(sql,/false,25000000/);
 assert.match(sql,/as restrictive to authenticated/);
 assert.match(sql,/storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/);
 assert.match(sql,/grant execute on function public\.camp_expired_outgoing_mail_files\(text\) to service_role/);
});

test("25 MB is a combined decimal cap rather than a per-file limit",()=>{
 const size=policy.maxCampMailAttachmentBytes;
 assert.equal(size,25_000_000);
 assert.equal(policy.campMailFileError([{name:"a.pdf",size:13_000_000},{name:"b.pdf",size:12_000_000}]),null);
 assert.match(policy.campMailFileError([{name:"a.pdf",size:13_000_000},{name:"b.pdf",size:12_000_001}]),/25 MB/);
});
test("cleanup rejects invalid callers and removes only validated expired keys",async()=>{
 const key=owner+"/"+request+"/"+id+".pdf";
 const proof="1".repeat(64);
 let handle,deleted=[],dbCalls=0;
 const client={
   async rpc(name,args){
     assert.equal(name,"camp_expired_outgoing_mail_files");dbCalls++;
     return {data:args.cleanup_token===proof?[key,"../outside.txt",null]:null};
   },
   storage:{from(bucket){
     assert.equal(bucket,"camp-mail-outgoing");
     return {async remove(names){deleted.push(...names);return {};}};
   }},
 };
 load("supabase/functions/camp-mail-staging-cleanup/index.ts",{"npm:@supabase/supabase-js@2.95.0":{createClient:()=>client}},{
   serve(fn){handle=fn;},env:{get:()=> "fixture"},
 });
 const requestOf=(token)=>new Request("https://example.test/cleanup",{method:"POST",headers:token?{Authorization:"Bearer "+token}:{}});
 assert.equal((await handle(requestOf())).status,401);
 assert.equal(dbCalls,0);
 assert.equal((await handle(requestOf("0".repeat(64)))).status,401);
 assert.deepEqual(deleted,[]);
 const ok=await handle(requestOf(proof));
 assert.equal(ok.status,200);
 assert.deepEqual(await ok.json(),{ok:true,expired:1});
 assert.deepEqual(deleted,[key]);
});
