"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {getSupabaseBrowserClient} from "@/lib/supabase-browser";
import {campAliasMessagePreview} from "@/lib/camp-alias-message-preview";
import {aliasLocalPart} from "@/lib/camp-custom-alias";
import type { CampMailboxGuard } from "@/lib/camp-admin-mailboxes";
import CampEmailLinks from "./CampEmailLinks";
import styles from "./camp-admin-workspace.module.css";
import {CampMailAttachmentFields, describeCampMailFiles, prepareCampMailFiles} from "./CampMailAttachmentFields";
export type CampAlias={local_part:string;label:string;enabled:boolean;access_emails:string[];forwarder_ids:string[]};
type Person={id:string;email:string;display_name:string};
type Message={id:string;direction:string;from_email:string;to_email:string;subject:string;body?:string;state:string;read_at:string|null;archived:boolean;created_at:string;attachment_names:string[];archive_complete?:boolean;html_body?:string;files?:{id:string;filename:string;byte_size:number;ready:boolean}[];deliveries?:{forwarder_id:string;state:string;attempts:number}[]};
export async function campAliasRequest(query:Record<string,string>={},data?:Record<string,unknown>){
  const {data:auth}=await getSupabaseBrowserClient().auth.getSession();
  if(!auth.session?.access_token)throw new Error("Sign in again.");
  const r=await fetch("/api/admin/email-aliases"+(data?"":"?"+new URLSearchParams(query)),{method:data?"POST":"GET",
    headers:{Authorization:"Bearer "+auth.session.access_token,...(data?{"Content-Type":"application/json"}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),cache:"no-store"});
  const result=await r.json();if(!r.ok)throw new Error(result.error||"Custom mail unavailable");return result;
}
const messageStyle = { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } as const;
function AliasMessageBody({body,html}:{body:string;html:string}) {
  const {text,hasHiddenHistory}=campAliasMessagePreview(body);
  const [showOriginal,setShowOriginal]=useState(false);
  const originalHtml=html ? (<iframe title="Email HTML preview" sandbox="" referrerPolicy="no-referrer" style={{width:"100%",minHeight:200,border:0}} srcDoc={"<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'\">"+html}/>) : null;
  const hasText=!!text.trim();
  return <>
    {hasText ? <p style={messageStyle}>{text}</p> : originalHtml}
    {hasText && (hasHiddenHistory || !!html) && <details onToggle={e=>setShowOriginal(e.currentTarget.open)}>
      <summary>Show original</summary>
      {showOriginal && <>{hasHiddenHistory && <p style={messageStyle}>{body}</p>}{originalHtml}</>}
    </details>}
  </>;
}
const empty:CampAlias={local_part:"",label:"",enabled:true,access_emails:[],forwarder_ids:[]};
export default function CampAliasAdmin({mode,mailbox,onGuardChange}:{mode:"settings"|"inbox";mailbox?:CampAlias;onGuardChange?:(guard:CampMailboxGuard)=>void}){
  const selected=mailbox?.local_part||"";
  const [aliases,setAliases]=useState<CampAlias[]>([]),[people,setPeople]=useState<Person[]>([]),[self,setSelf]=useState("");
  const [edit,setEdit]=useState<CampAlias>(empty),[access,setAccess]=useState(""),[folder,setFolder]=useState("inbox");
  const [messages,setMessages]=useState<Message[]>([]),[message,setMessage]=useState<Message|null>(null),[page,setPage]=useState(0);
  const [to,setTo]=useState(""),[subject,setSubject]=useState(""),[body,setBody]=useState(""),[replyId,setReplyId]=useState("");
  const [status,setStatus]=useState(""),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
  const request=useRef(""),generation=useRef(0);
  const [files,setFiles]=useState<File[]>([]);
  const [filter,setFilter]=useState(""),[opened,setOpened]=useState(false),[composing,setComposing]=useState(false);
  const details=useRef<HTMLHeadingElement>(null), list=useRef<HTMLInputElement>(null);
  const backToList=useRef(false);
  const dirty=Boolean(files.length||body.trim()||(!replyId&&(to.trim()||subject.trim()))||uncertain);
  useEffect(()=>{onGuardChange?.({busy,dirty});},[busy,dirty,onGuardChange]);
  const messageId=message?.id;
  useEffect(()=>{
    if(messageId||composing){
      details.current?.focus({preventScroll:true});details.current?.scrollIntoView({block:"nearest"});
    }else if(!opened&&backToList.current){backToList.current=false;list.current?.focus();}
  },[messageId,opened,composing]);
  function discardDraft() {
    if(dirty&&!window.confirm("Discard this draft? If a send was not confirmed, check Sent before trying again."))return false;
    setTo("");setSubject("");setBody("");setReplyId("");setFiles([]);setUncertain(false);request.current="";
    return true;
  }
  function closeDetail() {
    if(!discardDraft())return;
    backToList.current=true;setOpened(false);setComposing(false);setMessage(null);setStatus("");
  }
  function startCompose() {
    if(!discardDraft())return;
    setMessage(null);setOpened(false);setComposing(true);setStatus("");
  }
  const refresh=useCallback(async()=>{const r=await campAliasRequest();setAliases(r.aliases||[]);setPeople(r.recipients||[]);setSelf(r.email||"");},[]);
  const errorText=(e:unknown)=>e instanceof Error?e.message:"Mail operation failed.";
  useEffect(()=>{void refresh().catch(e=>setStatus(errorText(e)));},[refresh]);
  useEffect(()=>{
    if(mode!=="inbox")return;
    const g=++generation.current;setMessages([]);setMessage(null);setOpened(false);setComposing(false);setStatus("");setBusy(true);
    if(!selected){setBusy(false);return;}
    void campAliasRequest({alias:selected,folder,page:String(page)}).then(r=>{if(g===generation.current)setMessages(r.messages||[]);}).catch(e=>{if(g===generation.current)setStatus(errorText(e));}).finally(()=>{if(g===generation.current)setBusy(false);});
    return()=>{generation.current++;};
  },[selected,folder,page,mode]);
  function choose(a:CampAlias){setEdit(a);setAccess(a.access_emails.filter(x=>x!==self).join(", "));setStatus("");}
  async function save(){
    const local=aliasLocalPart(edit.local_part);
    if(!local||!edit.label.trim()){setStatus("Enter a valid address prefix and label.");return;}
    if(!window.confirm("Save access and forwarding settings for "+local+"@campriseagain.org?"))return;
    setBusy(true);setStatus("");
    try{await campAliasRequest({}, {action:"save",...edit,local_part:local,access_emails:access.split(",").map(x=>x.trim()).filter(Boolean)});
      await refresh();setEdit(empty);setAccess("");setStatus("Alias saved.");}
    catch(e){setStatus(errorText(e));}finally{setBusy(false);}
  }
  async function open(m:Message){
    const g=++generation.current;setMessage(null);setOpened(true);setBusy(true);setStatus("");
    try{const r=await campAliasRequest({alias:selected,id:m.id});if(g!==generation.current)return;setMessage(r.message);
      if(m.direction==="inbound"&&!m.read_at){await campAliasRequest({}, {action:"mark",local_part:selected,id:m.id,read:true});if(g===generation.current)setMessages(old=>old.map(x=>x.id===m.id?{...x,read_at:new Date().toISOString()}:x));}}
    catch(e){if(g===generation.current)setStatus(errorText(e));}finally{setBusy(false);}
  }
  async function send(){
    if(!selected||!body.trim()||(!replyId&&(!to.trim()||!subject.trim()))||uncertain)return;
    if(!window.confirm("Send this official Camp Rise Again email?\n\nFrom: "+selected+"@campriseagain.org\nTo: "+to+"\nSubject: "+subject+describeCampMailFiles(files)+"\n\nSending cannot be undone."))return;
    setBusy(true);setStatus("");request.current ||= crypto.randomUUID();
    let submitted=false;
    try{const staged=await prepareCampMailFiles(files,request.current);
      submitted=true;
      await campAliasRequest({}, {action:"send",local_part:selected,request_id:request.current,reply_to_id:replyId||null,to_email:to,subject,body,...staged.payload});
      void staged.release();
      request.current="";setBody("");setTo("");setSubject("");setReplyId("");setFiles([]);setComposing(false);setStatus("Message sent. Check Sent for a copy.");}
    catch(e){if(!submitted){request.current="";setStatus(errorText(e));return;}setUncertain(true);setStatus(errorText(e)+" Check Sent before composing again.");}finally{setBusy(false);}
  }
  async function download(fileId:string){
    if(!message)return;
    try{const result=await campAliasRequest({}, {action:"download",local_part:selected,messageId:message.id,id:fileId});
      const link=document.createElement("a");link.href=result.url;link.rel="noreferrer";link.referrerPolicy="no-referrer";link.click();}
    catch(e){setStatus(errorText(e));}
  }
  async function retryForward(forwarderId:string){
    if(!message||!window.confirm("Retry this confirmed rejected forwarding delivery?"))return;
    setBusy(true);
    try{await campAliasRequest({}, {action:"retry_forward",messageId:message.id,forwarderId});setStatus("Forwarding accepted by provider.");}
    catch(e){setStatus(errorText(e));}
    finally{try{const result=await campAliasRequest({alias:selected,id:message.id});setMessage(result.message);}catch(e){setStatus(errorText(e));}setBusy(false);}
  }
  async function mark(archived:boolean){
    if(!message)return;setBusy(true);
    try{await campAliasRequest({}, {action:"mark",local_part:selected,id:message.id,archived});setMessages(old=>old.filter(x=>x.id!==message.id));setMessage(null);setOpened(false);}
    catch(e){setStatus(errorText(e));}finally{setBusy(false);}
  }
  if(mode==="settings")return <section className="form-card"><h2>Custom Email Addresses</h2>
    <p className="section-copy">Create addresses without another Resend inbox. Messages are private to explicitly selected Camp administrators. Only verified forwarding recipients can receive copies.</p>
    {aliases.map(a=><div className="card" key={a.local_part}><strong>{a.local_part}@campriseagain.org</strong><p>{a.label} · {a.enabled?"Active":"Paused"}</p>
      <p>Forwarding: {a.forwarder_ids.map(id=>people.find(p=>p.id===id)?.email||"Unavailable recipient").join(", ")||"None"}</p>
      <button type="button" className="btn btn-secondary" onClick={()=>choose(a)} disabled={busy}>Edit</button></div>)}
    <div className="field"><label>Address prefix</label><input value={edit.local_part} readOnly={aliases.some(a=>a.local_part===edit.local_part)} onChange={e=>setEdit({...edit,local_part:e.target.value})} placeholder="admin" maxLength={48}/><small>@campriseagain.org</small></div>
    <div className="field"><label>Display label</label><input value={edit.label} onChange={e=>setEdit({...edit,label:e.target.value})} maxLength={100}/></div>
    <div className="field"><label>Additional administrators who may read, send and manage (comma-separated login emails)</label><input value={access} onChange={e=>setAccess(e.target.value)} placeholder="director@example.com"/><small>Your own account is included.</small></div>
    <fieldset><legend>Forward to verified recipients</legend>{people.map(p=><label key={p.id} style={{display:"block"}}><input type="checkbox" checked={edit.forwarder_ids.includes(p.id)} onChange={()=>setEdit({...edit,forwarder_ids:edit.forwarder_ids.includes(p.id)?edit.forwarder_ids.filter(x=>x!==p.id):[...edit.forwarder_ids,p.id]})}/> {p.display_name} — {p.email}</label>)}
    <p>Add and verify new recipients above, then refresh this section.</p><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void refresh().catch(e=>setStatus(errorText(e)))}>Refresh recipients</button></fieldset>
    <label><input type="checkbox" checked={edit.enabled} onChange={e=>setEdit({...edit,enabled:e.target.checked})}/> Receive and send mail</label>
    <div className="actions"><button className="btn btn-primary" disabled={busy} onClick={()=>void save()} type="button">Save address</button><button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>{setEdit(empty);setAccess("");}}>New / clear</button></div>
    {status&&<p role="status">{status}</p>}</section>;
  const filtered=messages.filter(m=>[m.subject,m.from_email,m.to_email].some(value=>value?.toLowerCase().includes(filter.trim().toLowerCase())));
  return <section className="form-card" aria-label="Custom mailbox">
    {status&&<p className="status" role="status">{status}</p>}
    {selected&&<>
      <div className="actions" aria-label="Mailbox folders">
        {([["inbox","Inbox"],["sent","Sent"],["archive","Archived"]] as const).map(([f,label])=><button key={f} className={"btn "+(f===folder?"btn-primary":"btn-secondary")} aria-pressed={f===folder} disabled={busy}
          onClick={()=>{if(f!==folder&&discardDraft()){setFolder(f);setPage(0);setFilter("");}}} type="button">{label}</button>)}
        <button type="button" className="btn btn-secondary" disabled={busy||!mailbox?.enabled||composing} onClick={startCompose}>+ Compose</button>
      </div>
      {opened&&<article className="card" aria-label="Opened message">
        <div className="actions"><button className="btn btn-secondary" type="button" disabled={busy} onClick={closeDetail}>Back to list</button></div>
        {!message&&busy&&<p role="status">Opening message…</p>}
        {message&&<>
          <h3 tabIndex={-1} className={styles.focusTarget} ref={details}>{message.subject||"(No subject)"}</h3>
          <p>From: {message.from_email} · To: {message.to_email}</p>
          <AliasMessageBody key={message.id} body={message.body||""} html={message.html_body||""}/>
          <CampEmailLinks key={"links-"+message.id} html={message.html_body||""}/>
          {message.direction==="inbound"&&!message.archive_complete&&<p>Archive incomplete. Attachments may still be processing.</p>}
          {message.files?.map(file=><button key={file.id} type="button" disabled={!file.ready} onClick={()=>void download(file.id)}>{file.filename} · {file.ready?"Download":"Pending"}</button>)}
          {!!message.deliveries?.length&&<details><summary>Forwarding status</summary>{message.deliveries.map(d=><p key={d.forwarder_id}>{people.find(p=>p.id===d.forwarder_id)?.email||"Former recipient"}: {d.state} ({d.attempts}/3){d.state==="rejected"&&d.attempts<3&&<button type="button" disabled={busy} onClick={()=>void retryForward(d.forwarder_id)}>Retry</button>}</p>)}</details>}
          <div className="actions">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{if(discardDraft())void mark(!message.archived);}}>{message.archived?"Unarchive":"Archive"}</button>
            {message.direction==="inbound"&&<button type="button" className="btn btn-primary" disabled={busy||uncertain||!mailbox?.enabled||!!replyId} onClick={()=>{setReplyId(message.id);setTo(message.from_email);setSubject("Re: "+message.subject.replace(/^(?:Re:\s*)+/i,""));setBody("");request.current="";window.requestAnimationFrame(()=>document.getElementById("camp-alias-message")?.focus());}}>Reply</button>}
          </div>
        </>}
      </article>}
      {!opened&&!composing&&<>
        <div className="field"><label htmlFor="camp-alias-filter">Filter this page</label><input id="camp-alias-filter" ref={list} type="search" placeholder="Search sender or subject" value={filter} onChange={e=>setFilter(e.target.value)}/></div>
        {filtered.map(m=><button key={m.id} className="card" type="button" disabled={busy} onClick={()=>void open(m)} style={{display:"block",width:"100%",textAlign:"left",marginBottom:8}}><strong>{m.subject||"(No subject)"}</strong><div>{m.direction==="inbound"?m.from_email:m.to_email} · {m.state} · {new Date(m.created_at).toLocaleString()}{m.direction==="inbound"&&!m.read_at?" · Unread":""}</div></button>)}
        {!filtered.length&&<p className="section-copy">{busy?"Loading messages…":"No matching messages on this page."}</p>}
        {(page>0||messages.length>=30)&&<div className="actions"><button type="button" className="btn btn-secondary" disabled={busy||page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><button type="button" className="btn btn-secondary" disabled={busy||messages.length<30} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      </>}
      {(composing||replyId)&&<form className="card" onSubmit={e=>{e.preventDefault();void send();}}>
        <h3 tabIndex={-1} className={styles.focusTarget} ref={composing?details:undefined}>{replyId?"Reply":"New email"}</h3>
        <p>From: {selected}@campriseagain.org</p>
        <div className="field"><label htmlFor="camp-alias-to">To</label><input id="camp-alias-to" required type="email" value={to} disabled={!!replyId||busy||uncertain} onChange={e=>setTo(e.target.value)}/></div>
        <div className="field"><label htmlFor="camp-alias-subject">Subject</label><input id="camp-alias-subject" required value={subject} disabled={!!replyId||busy||uncertain} onChange={e=>setSubject(e.target.value)} maxLength={160}/></div>
        <div className="field"><label htmlFor="camp-alias-message">Message</label><textarea id="camp-alias-message" required value={body} disabled={busy||uncertain} onChange={e=>setBody(e.target.value)} maxLength={12000}/></div>
        <CampMailAttachmentFields id="camp-alias-files" files={files} onChange={next=>{setFiles(next);request.current="";}} disabled={busy||uncertain}/>
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy||uncertain||!body.trim()||!mailbox?.enabled}>Review &amp; Send</button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{if(uncertain&&!window.confirm("Have you reviewed Sent and confirmed this is not a duplicate?"))return;if(discardDraft())setComposing(false);}}>Cancel</button>
        </div>
      </form>}
    </>}
  </section>;
}
