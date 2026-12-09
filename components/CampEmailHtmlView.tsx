"use client";

import { useMemo } from "react";
import { campEmailHtmlView } from "@/lib/camp-email-links";

export default function CampEmailHtmlView({html,loadRemoteImages=false}:{html:string;loadRemoteImages?:boolean}) {
  const preview=useMemo(()=>campEmailHtmlView(html,loadRemoteImages),[html,loadRemoteImages]);
  if(!preview)return <p>HTML view is unavailable for this message. Try the plain-text version.</p>;
  return <iframe title="Protected email HTML view" sandbox="allow-popups allow-popups-to-escape-sandbox"
    referrerPolicy="no-referrer" srcDoc={preview}
    style={{display:"block",width:"100%",height:"clamp(320px, 62vh, 600px)",marginTop:12,
      border:"1px solid #dae4dc",borderRadius:10,background:"#fff"}}/>;
}
