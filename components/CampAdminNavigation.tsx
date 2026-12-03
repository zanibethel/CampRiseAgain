"use client";

import type { ReactNode } from "react";
import styles from "./camp-admin-workspace.module.css";

export const toolGroups = [
  { title: "Communications", items: [["inbox","Inbox"],["crm","Contacts & Announcements"],["email","Email Forwarding"]] },
  { title: "People & Forms", items: [["submissions","Form Submissions"],["staff","Meet the Staff"],["admins","Admin Management"]] },
  { title: "Website", items: [["home","Home Page"],["faq","Frequently Asked Questions"],["resources","Resources Page"],["memorial","Michael’s Photos"],["past-camps","Past Camps Gallery"]] },
  { title: "Reporting", items: [["analytics","Visitor Analytics"]] },
] as const;
export type WorkspaceSection = "overview" | "more" | (typeof toolGroups)[number]["items"][number][0];

const daily = [
  { section:"inbox", title:"Inbox", detail:"Read, reply or compose", icon:"inbox" },
  { section:"submissions", title:"Submissions", detail:"Camper, volunteer and contact forms", icon:"forms" },
  { section:"crm", title:"Contacts", detail:"Manage contacts and announcements", icon:"people" },
] as const;
const destinations = [
  { section:"overview", title:"Home", icon:"home" },
  { section:"inbox", title:"Inbox", icon:"inbox" },
  { section:"submissions", title:"Forms", icon:"forms" },
  { section:"more", title:"More", icon:"more" },
] as const;
type IconName = typeof daily[number]["icon"] | typeof destinations[number]["icon"];
const paths: Record<IconName,ReactNode> = {
  home:<><path d="m3 10 9-7 9 7M5 9v11h14V9M10 20v-6h4v6"/></>,
  inbox:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
  forms:<><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/></>,
  people:<><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
};
function Icon({name}:{name:IconName}) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
export function CampAdminHeader({section,onNavigate,onSignOut}:{section:WorkspaceSection;onNavigate:(section:WorkspaceSection)=>void;onSignOut:()=>void}) {
  const current = section==="overview" || section==="inbox" || section==="submissions" ? section : "more";
  return <>
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <button className={styles.brand} type="button" onClick={()=>onNavigate("overview")}>
          <span className={styles.brandMark} aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m3 17 6-9 4 5 3-4 5 8H3Z" strokeLinejoin="round"/></svg></span>
          <span><strong>Camp Rise Again</strong><small>ADMIN WORKSPACE</small></span>
        </button>
        <button className={styles.signOut} type="button" onClick={onSignOut}>Sign out</button>
      </div>
    </header>
    <nav className={styles.nav} aria-label="Admin navigation">
      {destinations.map(item=><button key={item.section} type="button" aria-current={current===item.section?"page":undefined} onClick={()=>onNavigate(item.section)}>
        <span><Icon name={item.icon}/></span>{item.title}
      </button>)}
    </nav>
  </>;
}
export function CampAdminOverview({onNavigate}:{onNavigate:(section:WorkspaceSection)=>void}) {
  return <section aria-labelledby="camp-admin-home" className={styles.overview}>
    <p className={styles.eyebrow}>QUICK ACTIONS</p>
    <h1 id="camp-admin-home">Admin Home</h1>
    <p className={styles.description}>Start with the tools you use most.</p>
    <div className={styles.quickGrid}>
      {daily.map(item=><button key={item.section} className={styles.quick} type="button" onClick={()=>onNavigate(item.section)}>
        <span className={styles.quickIcon}><Icon name={item.icon}/></span>
        <span><strong>{item.title}</strong><small>{item.detail}</small></span>
        <span className={styles.chevron} aria-hidden="true">›</span>
      </button>)}
    </div>
    <div className={styles.moreCard}><strong>Site &amp; settings</strong>
      <button type="button" onClick={()=>onNavigate("more")}>See all admin tools <span aria-hidden="true">›</span></button>
    </div>
  </section>;
}
export function CampAdminDirectory({onNavigate}:{onNavigate:(section:WorkspaceSection)=>void}) {
  return <section aria-labelledby="camp-admin-tools">
    <p className={styles.eyebrow}>ADMIN WORKSPACE</p>
    <h1 id="camp-admin-tools">More tools</h1>
    <div className={styles.directory}>
      {toolGroups.map(group=><section className={styles.toolGroup} key={group.title}>
        <h2>{group.title}</h2>
        {group.items.map(([id,label])=><button key={id} type="button" onClick={()=>onNavigate(id)}>{label}<span aria-hidden="true">›</span></button>)}
      </section>)}
    </div>
    <a className={styles.publicLink} href="/" target="_blank" rel="noreferrer">View public website <span aria-hidden="true">↗</span></a>
  </section>;
}
