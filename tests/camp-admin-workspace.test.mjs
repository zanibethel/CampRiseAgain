import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { campSharedBoxes, resolveCampMailbox } from "../lib/camp-admin-mailboxes.ts";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("the picker distinguishes existing native mailboxes from approved custom aliases",()=>{
  for(const id of campSharedBoxes)assert.deepEqual(resolveCampMailbox("shared:"+id,[]),{kind:"shared",id});
  assert.deepEqual(resolveCampMailbox("custom:admin",["admin"]),{kind:"custom",id:"admin"});
  for(const value of ["shared:admin","custom:admin:extra","custom:other","info","custom:","__proto__:admin"])
    assert.equal(resolveCampMailbox(value,["admin"]),null);
  assert.equal(resolveCampMailbox("custom:admin",[]),null);
});
test("custom options use the authenticated scoped mailbox listing and reuse existing access checks",()=>{
  const ui=read("components/CampMailWorkspace.tsx");
  assert.match(ui,/campAliasRequest\(\)/);
  assert.match(ui,/resolveCampMailbox\(next,aliases\.map/);
  assert.match(ui,/disabled=\{guard\.busy\}/);
  assert.match(ui,/discard this draft/);
  const bridge=read("supabase/functions/camp-email-bridge/index.ts");
  assert.match(bridge,/\.contains\("access_emails",\[adminEmail\]\)/);
  assert.match(bridge,/aliasRecord\(local\)/);
});
test("every existing admin destination stays available with a responsive navigation and one mailbox picker",()=>{
  const directory=read("components/CampAdminNavigation.tsx");
  const page=read("app/admin/page.tsx");
  for(const section of ["inbox","crm","email","submissions","staff","admins","home","faq","resources","memorial","past-camps","analytics"]){
    assert.ok(directory.includes('["'+section+'",'), "Missing directory item: "+section);
    assert.ok(page.includes('activeSection === "'+section+'"'), "Missing rendered section: "+section);
  }
  assert.match(read("components/camp-admin-workspace.module.css"),/safe-area-inset-bottom/);
  const ui=read("components/CampAliasAdmin.tsx");
  assert.match(ui,/!opened&&!composing/);
  assert.match(ui,/Back to list/);
  assert.match(ui,/AliasMessageBody/);
  assert.doesNotMatch(ui,/<select/);
});
