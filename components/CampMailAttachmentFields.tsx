"use client";

import { useState } from "react";
import { campMailAttachmentAccept, campMailAttachmentGuide, campMailFileError } from "@/lib/camp-mail-attachment-policy";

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
    {files.length>0&&<ul>{files.map((file,index)=><li key={index+":"+file.name} style={{overflowWrap:"anywhere"}}>
      {file.name} · {Math.max(1,Math.ceil(file.size/1024))} KB{" "}
      <button type="button" disabled={disabled} aria-label={"Remove "+file.name}
        onClick={()=>{setError("");onChange(files.filter((_,i)=>i!==index));}}>Remove</button>
    </li>)}</ul>}
  </div>;
}
export async function encodeCampMailFiles(files:File[]){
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
