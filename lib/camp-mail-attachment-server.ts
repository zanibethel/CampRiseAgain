import { campMailContentType, campMailFileError, maxCampMailAttachments, maxCampMailInlineBytes } from "./camp-mail-attachment-policy";

export const maxCampMailRequestBytes = 4_300_000;
export class CampMailInputError extends Error {
  constructor(message:string, public readonly status=400){super(message);}
}
export async function readCampMailJson(req:Request):Promise<Record<string,unknown>> {
  if(req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()!=="application/json")
    throw new CampMailInputError("JSON required.",415);
  const length=Number(req.headers.get("content-length")||0);
  if(length>maxCampMailRequestBytes)throw new CampMailInputError("Email and attachments are too large.",413);
  const reader=req.body?.getReader();
  if(!reader)throw new CampMailInputError("A message is required.");
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,raw="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxCampMailRequestBytes)throw new CampMailInputError("Email and attachments are too large.",413);
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
    const parsed:unknown=JSON.parse(raw);
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("Request is not an object.");
    return parsed as Record<string,unknown>;
  }catch(error){
    if(error instanceof CampMailInputError)throw error;
    throw new CampMailInputError("Invalid message.");
  }finally{void reader.cancel().catch(()=>{});}
}

export function validateCampMailAttachments(input:unknown) {
  if(input===undefined)return [];
  if(!Array.isArray(input)||input.length>maxCampMailAttachments)throw new CampMailInputError("Choose up to 5 files.");
  const attachments=input.map(file=>{
    if(!file||typeof file.filename!=="string"||typeof file.content!=="string"||
       !file.content||file.content.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(file.content))
      throw new CampMailInputError("An attachment could not be read.");
    const content=Buffer.from(file.content,"base64");
    if(content.toString("base64")!==file.content)throw new CampMailInputError("An attachment could not be read.");
    const contentType=campMailContentType(file.filename);
    if(!contentType)throw new CampMailInputError("This attachment type or filename isn’t supported.");
    return {filename:file.filename as string,content:file.content as string,contentType,size:content.length};
  });
  const invalid=campMailFileError(attachments.map(file=>({name:file.filename,size:file.size})));
  if(invalid)throw new CampMailInputError(invalid);
  if(attachments.reduce((sum,file)=>sum+file.size,0)>maxCampMailInlineBytes)
    throw new CampMailInputError("Large files must be uploaded first.");
  return attachments.map(({filename,content,contentType})=>({filename,content,contentType}));
}
export function safeCampResendDownload(value:unknown):string|null {
  if(typeof value!=="string")return null;
  try{
    const url=new URL(value);
    if(url.protocol!=="https:"||url.hostname!=="cdn.resend.app"||url.port||url.username||url.password)return null;
    return url.href;
  }catch{return null;}
}
