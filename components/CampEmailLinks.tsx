"use client";

import { useMemo } from "react";
import { campEmailLinks } from "@/lib/camp-email-links";

export default function CampEmailLinks({html}:{html:string}) {
  const links = useMemo(() => campEmailLinks(html), [html]);
  if (!links.length) return null;
  return <details style={{marginTop:12}}>
    <summary style={{cursor:"pointer",paddingBlock:8}}>Open email links in browser</summary>
    <p className="section-copy">Check the destination before opening. Links open in a new tab.</p>
    <ul style={{display:"grid",gap:2,paddingInlineStart:20}}>
      {links.map(link => <li key={link.href} style={{overflowWrap:"anywhere"}}>
        <a style={{display:"inline-block",minHeight:44,paddingBlock:8,color:"#174f9e",
          textDecoration:"underline",textUnderlineOffset:3}} href={link.href}
          target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <span>Open {link.host}{link.label ? " · " + link.label : ""}</span>
        </a>
      </li>)}
    </ul>
  </details>;
}
