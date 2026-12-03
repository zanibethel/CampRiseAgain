import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as policy from "../lib/camp-mail-attachment-policy.ts";
import * as helpers from "../lib/camp-email-helpers.ts";
import * as brand from "../lib/camp-admin-email-html.ts";

function load(path,dependencies,provider=globalThis.fetch) {
  const src=readFileSync(new URL("../"+path,import.meta.url),"utf8");
  const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod={exports:{}};
  new Function("require","module","exports","fetch","process",code)(n=>{
    assert.ok(Object.hasOwn(dependencies,n),"Unexpected dependency "+n);
    return dependencies[n];
  },mod,mod.exports,provider,{env:{CAMP_RESEND_API_KEY:"fixture-key"}});
  return mod.exports;
}

const attachmentServer=load("lib/camp-mail-attachment-server.ts",{"./camp-mail-attachment-policy":policy});
const file={filename:"note.txt",content:"aGVsbG8="};
const thread="12345678-1234-4234-a234-123456789001",message="12345678-1234-4234-a234-123456789002",attachment="12345678-1234-4234-a234-123456789003";
const requestId="12345678-1234-4234-a234-123456789004",draftId="12345678-1234-4234-a234-123456789005";
const jwt="fixture."+Buffer.from(JSON.stringify({email:"admin@example.org"})).toString("base64url")+".fixture";
const headers={Authorization:"Bearer "+jwt,"Content-Type":"application/json"};
const request=(method,fields)=>new Request("https://camp.example/api/admin/inbox",{method,headers,body:JSON.stringify(fields)});
class CampBridgeError extends Error{constructor(message,status){super(message);this.status=status;}}
const common={
  "node:crypto":{randomUUID:()=>requestId},
  "@/lib/camp-email-helpers":helpers,
  "@/lib/camp-admin-email-html":brand,
  "@/lib/camp-email-branding":{currentCampLogoUrl:async()=>undefined},
  "@/lib/camp-mail-attachment-server":attachmentServer,
  "@/lib/camp-mail-staged-files":{readCampMailStagedFiles:async()=>{throw new Error("Unexpected staged attachment");}},
};
function native({allowed=true,scopedAttachment=attachment,download="https://cdn.resend.app/test?signature=fixture",direction="inbound"}={}){
  const seen=[];
  const route=load("app/api/admin/inbox/route.ts",{
    ...common,"@/lib/camp-supabase-bridge":{CampBridgeError,campBridge:async()=>{
      if(!allowed)throw new CampBridgeError("Forbidden",403);
      return {forwarders:[]};
    }},
  },async(url,options)=>{
    const path=new URL(url).pathname;
    seen.push({path,method:options.method,body:options.body?JSON.parse(options.body):undefined});
    if(path.endsWith("/attachments/"+attachment))return Response.json({id:attachment,download_url:download});
    if(path.endsWith("/emails/"+message))return Response.json({id:message,direction,from:"sender@example.org",attachments:[{id:scopedAttachment,filename:file.filename,size:5}]});
    if(path.endsWith("/drafts"))return Response.json({id:draftId});
    if(path.endsWith("/send")||path.endsWith("/reply"))return Response.json({id:message});
    throw new Error("Unexpected provider request");
  });
  return {route,seen};
}
const downloadRequest=()=>new Request("https://camp.example/api/admin/inbox?"+new URLSearchParams({view:"attachment",inbox:"info",thread,message,attachment}),{headers});
test("shared downloads re-check Camp admin access and scope the file to the selected message",async()=>{
  const denied=native({allowed:false});
  assert.equal((await denied.route.GET(downloadRequest())).status,403);
  assert.deepEqual(denied.seen,[]);
  const wrong=native({scopedAttachment:draftId});
  assert.equal((await wrong.route.GET(downloadRequest())).status,404);
  assert.equal(wrong.seen.length,1);
  const good=native();
  const res=await good.route.GET(downloadRequest());
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control"),/no-store/);
  assert.equal((await res.json()).url,"https://cdn.resend.app/test?signature=fixture");
  assert.ok(good.seen[0].path.startsWith("/inboxes/"));
  assert.equal(good.seen[1].path,"/emails/receiving/"+message+"/attachments/"+attachment);
  const sent=native({direction:"outbound"});
  assert.equal((await sent.route.GET(downloadRequest())).status,200);
  assert.equal(sent.seen[1].path,"/emails/"+message+"/attachments/"+attachment);
});
test("download only emits signed URLs on the approved provider CDN",async()=>{
  for(const url of ["http://cdn.resend.app/test","https://cdn.resend.app.evil.test/test","https://user@cdn.resend.app/test","https://cdn.resend.app:444/test","javascript:alert(1)"]){
    const fixture=native({download:url});
    assert.equal((await fixture.route.GET(downloadRequest())).status,502);
  }
});
test("shared compose and reply pass files with the provider wire format without changing reply scope",async()=>{
  const n=native();
  const basic={inbox:"info",text:"Test",requestId,attachments:[file]};
  assert.equal((await n.route.POST(request("POST",{...basic,action:"new",to:"example@example.org",subject:"Test message"}))).status,200);
  assert.equal((await n.route.POST(request("POST",{...basic,action:"reply",thread,message}))).status,200);
  const outer=n.seen.filter(c=>c.path.endsWith("/drafts")||c.path.endsWith("/reply"));
  assert.equal(outer.length,2);
  for(const c of outer)assert.deepEqual(c.body.attachments,[{...file,content_type:"text/plain"}]);
  assert.equal(outer[1].body.reply_all,false);
  assert.equal(n.seen[1].body.attachments,undefined);
});
test("custom compose and reply preserve alias ACL checks and never pass file bytes to the bridge",async()=>{
  const calls=[],sent=[];
  let allow=true;
  const r=load("app/api/admin/email-aliases/route.ts",{
    ...common,"resend":{Resend:class{ emails={send:async payload=>{sent.push(payload);return {data:{id:message}};}};}},
    "@/lib/camp-supabase-bridge":{CampBridgeError,campBridge:async(action,params)=>{
      calls.push({action,params});
      if(action==="admin_alias_reserve"){
        if(!allow)throw new CampBridgeError("Forbidden",403);
        return {recipient:"sender@example.org",subject:"Message",body:"Sample",signature:"Camp",originalMessageId:params.reply_to_id?"<parent@example.org>":null};
      }
      return {ok:true};
    }},
  });
  for(const reply_to_id of [null,message]){
    const res=await r.POST(request("POST",{action:"send",local_part:"admin",request_id:requestId,reply_to_id,attachments:[file]}));
    assert.equal(res.status,200);
  }
  assert.deepEqual(sent[0].attachments,[{...file,contentType:"text/plain"}]);
  assert.deepEqual(sent[1].attachments,sent[0].attachments);
  assert.equal(sent[1].headers["In-Reply-To"],"<parent@example.org>");
  assert.ok(calls.every(x=>!Object.hasOwn(x.params,"attachments")));
  allow=false;
  assert.equal((await r.POST(request("POST",{action:"send",local_part:"admin",request_id:requestId,attachments:[file]}))).status,403);
  assert.equal(sent.length,2);
});
test("oversize, empty, invalid base64, risky names and URL-only files fail closed",async()=>{
  const big=Buffer.alloc(policy.maxCampMailAttachmentBytes+1).toString("base64");
  for(const files of [[{...file,content:big}],[{...file,content:""}],[{...file,content:"AA==\n"}],[{...file,filename:"../../hi.pdf"}],[{...file,filename:"invoice.pdf.exe"}],[{filename:"file.txt",url:"https://example.org"}],Array(6).fill(file)])
    assert.throws(()=>attachmentServer.validateCampMailAttachments(files));
  const n=native();
  assert.equal((await n.route.POST(request("POST",{inbox:"info",action:"new",subject:"Good subject",text:"Sample",to:"sender@example.org",requestId,attachments:[{...file,filename:"x.exe"}]}))).status,400);
  assert.deepEqual(n.seen,[]);
  const large=request("POST",{oversize:"x".repeat(attachmentServer.maxCampMailRequestBytes)});
  await assert.rejects(()=>attachmentServer.readCampMailJson(large),e=>e.status===413);
});
