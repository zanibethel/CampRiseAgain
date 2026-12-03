import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const bucket="camp-mail-outgoing";
const namePattern=/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/i;
Deno.serve(async(req)=>{
  if(req.method!=="POST")return new Response(null,{status:405});
  const token=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("Authorization")||"")?.[1];
  if(!token)return new Response(null,{status:401});
  const client=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const expired=await client.rpc("camp_expired_outgoing_mail_files",{cleanup_token:token});
  if(expired.error)return new Response(null,{status:503});
  if(!Array.isArray(expired.data))return new Response(null,{status:401});
  const names=expired.data.filter((name:unknown):name is string=>typeof name==="string"&&namePattern.test(name)).slice(0,100);
  if(names.length){
    const removal=await client.storage.from(bucket).remove(names);
    if(removal.error)return new Response(null,{status:503});
  }
  return Response.json({ok:true,expired:names.length},{headers:{"Cache-Control":"no-store"}});
});
