"use client";

import { useState } from "react";
import {getSupabaseBrowserClient} from "@/lib/supabase-browser";
import { campMailAttachmentAccept, campMailAttachmentGuide, campMailLargeDeliveryWarningBytes, campMailContentType, campMailFileError, campMailOutgoingBucket, maxCampMailInlineBytes } from "@/lib/camp-mail-attachment-policy";

export function CampMailAttachmentFields({id,files,onChange,disabled}:{
  id:string;files:File[];onChange:(files:File[])=>void;disabled:boolean;
}){
  const [error,setError]=useState("");
  return <div className="field">
    <label htmlFor={id}>Attachments</label>
    <input type="file" id={id} multiple accept={campMailAttachmentAccept} disabled={disabled} aria-describedby={id+"-help"}
      onChange={event=>{
        const next=[...files,...Array.from(event.target.files||[])];
        const problem=campMailFileError(next);
        setError(problem||"");
        event.target.value="";
        if(!problem)onChange(next);
      }}/>
    <small id={id+"-help"}>{campMailAttachmentGuide}</small>
    {error&&<p role="status">{error}</p>}
    {files.reduce((sum,file)=>sum+file.size,0)>campMailLargeDeliveryWarningBytes&&<small style={{display:"block"}}>Some recipients may reject emails this large. You can send fewer files per email if delivery fails.</small>}
    {files.length>0&&<ul>{files.map((file,index)=><li key={index+":"+file.name} style={{overflowWrap:"anywhere"}}>
      {file.name} · {Math.max(1,Math.ceil(file.size/1024))} KB{" "}
      <button type="button" disabled={disabled} aria-label={"Remove "+file.name}
        onClick={()=>{setError("");onChange(files.filter((_,i)=>i!==index));}}>Remove</button>
    </li>)}</ul>}
  </div>;
}
async function encodeCampMailFiles(files:File[]){
  const invalid=campMailFileError(files);
  if(invalid)throw new Error(invalid);
  return Promise.all(files.map(async file=>{
    const content=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>{
        const result=String(reader.result||"");
        const start=result.indexOf(",");
        if(start===-1)reject(new Error("Could not read "+file.name));
        else resolve(result.slice(start+1));
      };
      reader.onerror=()=>reject(new Error("Could not read "+file.name));
      reader.onabort=()=>reject(new Error("Attachment reading was interrupted."));
      reader.readAsDataURL(file);
    });
    return {filename:file.name,content};
  }));
}
export function describeCampMailFiles(files:File[]){
  return files.length?"\n\nAttachments: "+files.map(file=>file.name).join(", "):"";
}

/** Bigger drafts use a private Storage upload; the mail request carries opaque references. */
export async function prepareCampMailFiles(files:File[],requestId:string){
  const invalid=campMailFileError(files);
  if(invalid)throw new Error(invalid);
  if(files.reduce((size,file)=>size+file.size,0)<=maxCampMailInlineBytes)
    return {payload:{attachments:await encodeCampMailFiles(files)},release:async()=>{}};
  const client=getSupabaseBrowserClient();
  const {data,error}=await client.auth.getUser();
  if(error||!data.user?.id)throw new Error("Sign in again before uploading attachments.");
  const bucket=client.storage.from(campMailOutgoingBucket),paths:string[]=[];
  const release=async()=>{if(paths.length){try{await bucket.remove(paths);}catch{/* retained under the private owner prefix */}}};
  const refs=[];
  try{
    for(const file of files){
      const id=crypto.randomUUID();
      const path=data.user.id+"/"+requestId+"/"+id+"."+file.name.split(".").at(-1)!.toLowerCase();
      paths.push(path);
      const result=await bucket.upload(path,file,{contentType:campMailContentType(file.name)||"application/octet-stream",upsert:false});
      if(result.error)throw new Error("Could not upload "+file.name+". No email was sent.");
      refs.push({id,filename:file.name,size:file.size});
    }
  }catch(error){await release();throw error;}
  return {payload:{attachmentRefs:refs},release};
}
