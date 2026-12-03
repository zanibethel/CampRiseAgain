"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CampInboxAdmin from "./CampInboxAdmin";
import CampAliasAdmin, { campAliasRequest, type CampAlias } from "./CampAliasAdmin";
import { campSharedBoxes, clearCampMailboxGuard, resolveCampMailbox, type CampMailboxGuard } from "@/lib/camp-admin-mailboxes";
import { aliasLocalPart } from "@/lib/camp-custom-alias";
import styles from "./camp-admin-workspace.module.css";

export default function CampMailWorkspace({initialTo,initialContact,onGuardChange}:{
  initialTo:string; initialContact:string; onGuardChange:(state:CampMailboxGuard)=>void;
}) {
  const [choice,setChoice]=useState("shared:info");
  const [aliases,setAliases]=useState<CampAlias[]>([]);
  const [optionsState,setOptionsState]=useState<"loading"|"ready"|"error">("loading");
  const [revision,retryOptions]=useState(0);
  const [crmContext,setCrmContext]=useState(true);
  const [guard,setGuard]=useState(clearCampMailboxGuard);
  const liveGuard=useRef(clearCampMailboxGuard);
  const reportGuard=useCallback((next:CampMailboxGuard)=>{
    liveGuard.current=next;
    setGuard(next);
    onGuardChange(next);
  },[onGuardChange]);
  useEffect(()=>()=>onGuardChange(clearCampMailboxGuard),[onGuardChange]);
  useEffect(()=>{
    let live=true;
    void campAliasRequest().then(result=>{
      if(!live)return;
      setAliases(Array.isArray(result.aliases)?result.aliases.filter((a:CampAlias)=>a&&typeof a.local_part==="string"&&!!aliasLocalPart(a.local_part)&&aliasLocalPart(a.local_part)===a.local_part):[]);
      setOptionsState("ready");
    }).catch(()=>{if(live)setOptionsState("error");});
    return()=>{live=false;};
  },[revision]);
  const mailbox=resolveCampMailbox(choice,aliases.map(alias=>alias.local_part));
  function selectMailbox(next:string) {
    if(next===choice||!resolveCampMailbox(next,aliases.map(alias=>alias.local_part)))return;
    if(liveGuard.current.busy)return;
    if(liveGuard.current.dirty&&!window.confirm("Switch mailboxes and discard this draft? If a send was not confirmed, check Sent before trying again."))return;
    reportGuard(clearCampMailboxGuard);
    setCrmContext(false);
    setChoice(next);
  }
  return <section className={styles.inboxShell} aria-labelledby="camp-mail-workspace">
    <div className={styles.inboxHeader}><div><p className={styles.eyebrow}>COMMUNICATIONS</p><h1 id="camp-mail-workspace">Inbox</h1></div></div>
    <div className={styles.picker}><label htmlFor="camp-mailbox-picker">Mailbox</label>
      <select id="camp-mailbox-picker" value={choice} onChange={event=>selectMailbox(event.target.value)} disabled={guard.busy}>
        <optgroup label="Shared mailboxes">
          {campSharedBoxes.map(id=><option key={id} value={"shared:"+id}>{id}@campriseagain.org</option>)}
        </optgroup>
        {aliases.length>0&&<optgroup label="Custom mailboxes">
          {aliases.map(alias=><option key={alias.local_part} value={"custom:"+alias.local_part}>{alias.local_part}@campriseagain.org{alias.enabled?"":" (paused)"}</option>)}
        </optgroup>}
      </select>
    </div>
    {optionsState==="loading"&&<small role="status">Loading custom mailboxes…</small>}
    {optionsState==="error"&&<p role="status">Custom mailboxes couldn’t load. <button type="button" onClick={()=>{setOptionsState("loading");retryOptions(n=>n+1);}}>Retry</button></p>}
    <div className={styles.mailPane} key={choice}>
      {mailbox?.kind==="shared"&&<CampInboxAdmin box={mailbox.id} initialTo={crmContext?initialTo:""} initialContact={crmContext?initialContact:""} onGuardChange={reportGuard}/>}
      {mailbox?.kind==="custom"&&<CampAliasAdmin mode="inbox" mailbox={aliases.find(alias=>alias.local_part===mailbox.id)} onGuardChange={reportGuard}/>}
    </div>
  </section>;
}
