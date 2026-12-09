import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import test from "node:test";
import { campAdminEmailHtml, campMailFallbackLogo } from "../lib/camp-admin-email-html.ts";

const api=readFileSync(new URL("../app/api/admin/inbox/route.ts",import.meta.url),"utf8");
const webhook=readFileSync(new URL("../app/api/webhooks/camp-email/route.ts",import.meta.url),"utf8");
const branding=readFileSync(new URL("../lib/camp-email-branding.ts",import.meta.url),"utf8");
const ui=readFileSync(new URL("../components/CampInboxAdmin.tsx",import.meta.url),"utf8");
const admin=readFileSync(new URL("../app/admin/page.tsx",import.meta.url),"utf8");
const crm=readFileSync(new URL("../components/CampCRMAdmin.tsx",import.meta.url),"utf8");

test("all inbox operations verify current signed-in Camp admin through private bridge",()=>{
  assert.match(api,/const admin = await authorize\(req\)/);
  assert.match(api,/await authorize\(req\)/);
  assert.match(api,/campBridge<\{ forwarders: Forwarder\[\] \}>\("admin_list"/);
  assert.match(api,/CAMP_RESEND_API_KEY/);
  assert.doesNotMatch(api,/NEXT_PUBLIC_.*RESEND/);
});
test("inbox operations are scoped to preexisting Camp boxes and validate message ids",()=>{
  assert.match(api,/Object\.hasOwn\(CAMP_INBOXES, input\)/);
  assert.match(api,/UUID\.test\(input\)/);
  assert.match(api,/original\.direction !== "inbound"/);
  assert.match(api,/idempotencyKey/);
  assert.match(api,/camp-admin-reply:/);
  assert.match(api,/camp-admin-send:/);
});
test("incoming HTML is confined to a script-disabled sandbox with remote images off by default",()=>{
  assert.match(api,/typeof m\.html === "string"/);
  const viewer=readFileSync(new URL("../components/CampEmailHtmlView.tsx",import.meta.url),"utf8");
  assert.match(ui,/<CampEmailHtmlView html=.*loadRemoteImages=\{loadRemoteImages\}/);
  assert.match(viewer,/sandbox="allow-popups allow-popups-to-escape-sandbox"/);
  assert.match(viewer,/referrerPolicy="no-referrer"/);
  assert.match(viewer,/srcDoc=\{preview\}/);
  assert.doesNotMatch(ui,/dangerouslySetInnerHTML/);
  assert.match(ui,/window\.confirm\(/);
});
test("all admin replies and new drafts send both safe HTML and plain text",()=>{
  assert.match(api,/campAdminEmailHtml\(text, admin\.signature/);
  assert.match(api,/\{ text: signed, html, \.\.\.files, reply_all: false \}/);
  assert.match(api,/text: signed, html, \.\.\.files \}/);
  assert.match(branding,/select\("logo_path"\)/);
  assert.match(branding,/camp-rise-again-branding/);
  assert.match(api,/currentCampLogoUrl/);
});
test("Gmail forwarding copies and staff replies retain their plain text and gain branded HTML",()=>{
  assert.match(webhook,/html: campAdminEmailHtml\(forwardText, "Camp Rise Again Team", logoUrl\)/);
  assert.match(webhook,/html: campAdminEmailHtml\(reply, signature, await currentCampLogoUrl\(\)\)/);
  assert.match(webhook,/text: replyBody/);
  assert.match(webhook,/text: forwardText/);
  assert.match(webhook,/camp-forward:/);
  assert.match(webhook,/camp-reply:/);
});
test("HTML email escapes untrusted message and signature text, preserving paragraphs",()=>{
  const html=campAdminEmailHtml('<script>alert("hello")</script>\n\nHello & goodbye','Zac <Support>\nCamp Team','https://campriseagain.org/logo.png');
  assert.match(html,/Camp Rise Again/);
  assert.match(html,/src="https:\/\/campriseagain\.org\/logo\.png"/);
  assert.match(html,/&lt;script&gt;alert\(&quot;hello&quot;\)&lt;\/script&gt;/);
  assert.match(html,/Hello &amp; goodbye/);
  assert.match(html,/Zac &lt;Support&gt;<br>Camp Team/);
  assert.doesNotMatch(html,/<script>/);
  assert.match(html,/<p style=/);
  assert.ok(campAdminEmailHtml("hi","Team","javascript:alert(1)").includes(campMailFallbackLogo()));
});
test("admin inbox is accessible from CRM contacts and independent of newsletters",()=>{
  assert.match(admin,/activeSection === "inbox"/);
  assert.match(admin,/CampMailWorkspace initialTo=\{composeTo\} initialContact=\{historyFor\}/);
  assert.match(crm,/Send Official Email/);
  assert.match(api,/\/drafts/);
  assert.doesNotMatch(api,/admin_campaign_begin|admin_campaign_eligible/);
});

test("ambiguous mail responses block retries until the draft is reviewed or edited",()=>{
  assert.match(ui,/sendUncertain/);
  assert.match(ui,/replyUncertain/);
  assert.match(ui,/composeRequest\.current/);
  assert.match(ui,/replyRequest\.current/);
  assert.match(ui,/Check Sent and any Resend drafts/);
  assert.match(ui,/Check this thread before attempting another reply/);
});
