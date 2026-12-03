import { Resend } from "resend";
import { campBridge, CampBridgeError } from "@/lib/camp-supabase-bridge";
import { campAdminEmailHtml, campAliasEmailContent } from "@/lib/camp-admin-email-html";
import { currentCampLogoUrl } from "@/lib/camp-email-branding";
import { CampMailInputError, readCampMailJson, validateCampMailAttachments } from "@/lib/camp-mail-attachment-server";
import { readCampMailStagedFiles } from "@/lib/camp-mail-staged-files";
export const runtime="nodejs";
export const maxDuration = 60;
export const dynamic="force-dynamic";
type Json=Record<string,unknown>;
function reply(value:unknown,status=200){return Response.json(value,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});}
function token(req:Request){const h=req.headers.get("authorization")||"";return h.startsWith("Bearer ")&&h.length<4096?h.slice(7):"";}
function failure(e:unknown){return e instanceof CampBridgeError||e instanceof CampMailInputError?reply({error:e.message},e.status):reply({error:"Custom mail temporarily unavailable"},503);}
export async function GET(req:Request){
  const t=token(req);if(!t)return reply({error:"Sign in required"},401);
  const q=new URL(req.url).searchParams;
  const local=q.get("alias");
  try{
    return reply(await campBridge(local?(q.get("id")?"admin_alias_message":"admin_alias_messages"):"admin_alias_list",
      local?{local_part:local,id:q.get("id"),folder:q.get("folder"),page:q.get("page")}: {},t));
  }catch(e){return failure(e);}
}
export async function POST(req:Request){
  const t=token(req);if(!t)return reply({error:"Sign in required"},401);
  try{
    const p=await readCampMailJson(req);
    if(p.action!=="send"&&(p.attachments!==undefined||p.attachmentRefs!==undefined))return reply({error:"Attachments are only supported when sending."},400);
    if(p.action==="save")return reply(await campBridge("admin_alias_save",p,t));
    if(p.action==="mark")return reply(await campBridge("admin_alias_mark",p,t));
    if(p.action==="download")return reply(await campBridge("admin_alias_file",p,t));
    if(p.action==="retry_forward"){
      const key=process.env.CAMP_RESEND_API_KEY;if(!key)return reply({error:"Mail not configured"},503);
      const claim=await campBridge<{claimed:boolean;email:string;attempt:number;message:{id:string;alias:string;from_email:string;subject:string;body:string;attachment_names:string[]}}>("admin_alias_forward_retry",p,t);
      if(!claim.claimed)return reply({error:"Forwarding no longer enabled"},409);
      const m=claim.message,address=m.alias+"@campriseagain.org";
      const body=["Camp Rise Again message received at: "+address,"Original sender: "+m.from_email,"Subject: "+m.subject,"",m.body.slice(0,14000)||"(HTML message: open the original in the portal.)",
        m.attachment_names.length?"Attachments are available in the private portal; files are not included in this copy.":"",
        "Reply from the Camp Rise Again admin portal. Do not reply to this forwarded copy."].filter(Boolean).join("\n");
      let sent=false,rejected=false;
      try{
        const result=await new Resend(key).emails.send({from:"Camp Rise Again <"+address+">",to:[claim.email],subject:"[Camp Rise Again / "+m.alias+"] "+m.subject,
          text:body,html:campAdminEmailHtml(body,"Camp Rise Again Team",await currentCampLogoUrl())},
          {idempotencyKey:"camp-alias-forward:"+m.id+":"+String(p.forwarderId)+":"+claim.attempt});
        sent=!result.error&&!!result.data?.id;rejected=(result.error as {statusCode?:number}|null)?.statusCode===429;
      }finally{await campBridge("alias_forward_finish",{messageId:m.id,forwarderId:p.forwarderId,sent,rejected});}
      return sent?reply({ok:true}):reply({error:rejected?"Provider rejected the send; review delivery state.":"Delivery uncertain; do not retry until reconciled."},502);
    }
    if(p.action!=="send")return reply({error:"Unknown action"},400);
    const key=process.env.CAMP_RESEND_API_KEY;if(!key)return reply({error:"Mail not configured"},503);
    if(p.attachmentRefs!==undefined&&p.attachments!==undefined)throw new CampMailInputError("Choose one attachment upload method.");
    const attachments=p.attachmentRefs===undefined?validateCampMailAttachments(p.attachments):await readCampMailStagedFiles(p.attachmentRefs,p.request_id,t);
    // Upload data is for Resend only; never pass file contents to the database bridge.
    const draft={local_part:p.local_part,request_id:p.request_id,reply_to_id:p.reply_to_id,to_email:p.to_email,subject:p.subject,body:p.body};
    const message=await campBridge<{recipient:string;subject:string;body:string;signature:string;originalMessageId:string|null}>("admin_alias_reserve",draft,t);
    const local=String(p.local_part).trim().toLowerCase();
    const address=local+"@campriseagain.org";
    let providerId="";
    try{
      const result=await new Resend(key).emails.send({from:"Camp Rise Again <"+address+">",to:[message.recipient],replyTo:address,
        subject:message.subject,...(attachments.length?{attachments}:{}),...campAliasEmailContent(message.body,message.signature,message.originalMessageId,await currentCampLogoUrl())},
        {idempotencyKey:"camp-alias-send:"+local+":"+String(p.request_id)});
      providerId=result.data?.id||"";
    }finally{
      await campBridge("admin_alias_finish",{local_part:local,request_id:p.request_id,provider_id:providerId},t);
    }
    return providerId?reply({ok:true}):reply({error:"Send not confirmed. Review Sent before attempting another message."},502);
  }catch(e){return failure(e);}
}
