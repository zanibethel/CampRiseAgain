import { campMailContentType, campMailFileError, campMailOutgoingBucket, maxCampMailAttachmentBytes, maxCampMailAttachments } from "./camp-mail-attachment-policy";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./camp-supabase-public";
import { CampMailInputError } from "./camp-mail-attachment-server";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function readCampMailStagedFiles(input:unknown,requestId:unknown,token:string,load=fetch){
  if(!Array.isArray(input)||input.length>maxCampMailAttachments||typeof requestId!=="string"||!uuid.test(requestId))
    throw new CampMailInputError("Invalid staged attachments.");
  if(input.length===0)return [];
  // Existing route authorization and Storage RLS independently validate the JWT.
  let owner="";
  try { owner=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString()).sub; } catch { /* handled below */ }
  if(typeof owner!=="string"||!uuid.test(owner))throw new CampMailInputError("Sign in again.",401);
  const seen=new Set<string>();
  const refs=input.map(raw=>{
    if(!raw||typeof raw.filename!=="string"||typeof raw.id!=="string"||!uuid.test(raw.id)||seen.has(raw.id))
      throw new CampMailInputError("Invalid staged attachment.");
    const contentType=campMailContentType(raw.filename);
    if(!contentType)throw new CampMailInputError("Unsupported attachment.");
    seen.add(raw.id);
    const filename=raw.filename as string;
    return {filename,contentType,id:raw.id as string,ext:filename.split(".").at(-1)!.toLowerCase(),size:raw.size as number};
  });
  const problem=campMailFileError(refs.map(({filename,size})=>({name:filename,size})));
  if(problem)throw new CampMailInputError(problem);
  const files=[];
  const deadline=AbortSignal.timeout(25000);
  let total=0;
  for(const file of refs){
    const path=owner+"/"+requestId+"/"+file.id+"."+file.ext;
    const res=await load(SUPABASE_URL+"/storage/v1/object/authenticated/"+campMailOutgoingBucket+"/"+path,{
      headers:{Authorization:"Bearer "+token,apikey:SUPABASE_PUBLISHABLE_KEY},cache:"no-store",redirect:"error",signal:deadline,
    });
    const declared=Number(res.headers.get("content-length")||0);
    if(!res.ok||!res.body||declared>file.size)throw new CampMailInputError("Attachment upload is incomplete. Add the file again.");
    const reader=res.body.getReader(),chunks:Uint8Array[]=[];
    let size=0;
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;total+=value.byteLength;
        if(size>file.size||total>maxCampMailAttachmentBytes)throw new CampMailInputError("Attachment size doesn’t match the upload.",413);
        chunks.push(value);
      }
    }finally{void reader.cancel().catch(()=>{});}
    if(size!==file.size)throw new CampMailInputError("Attachment upload size doesn’t match.");
    files.push({filename:file.filename,contentType:file.contentType,content:Buffer.concat(chunks,size).toString("base64")});
  }
  return files;
}
