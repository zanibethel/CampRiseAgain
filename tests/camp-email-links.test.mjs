import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {campEmailHtmlView, campEmailLinks} from "../lib/camp-email-links.ts";

test("keeps the destination of a verification button with its parameters intact", () => {
  const sample = '<a target="_blank" href="https://reg.usps.com/verify?token=fictional%2Bvalue&amp;flow=2"><strong>Complete email validation</strong></a>';
  assert.deepEqual(campEmailLinks(sample), [{
    href:"https://reg.usps.com/verify?token=fictional%2Bvalue&flow=2",
    host:"reg.usps.com",label:"Complete email validation",
  }]);
});

test("does not promote unsafe destinations or markup that isn't an email link", () => {
  const input = [
    '<a href="javascript:alert(1)">Script</a>',
    '<a href="java&#10;script:alert(1)">Control character</a>',
    '<a href="//wrong.example/path">Protocol relative</a>',
    '<a href="/relative">Relative</a>',
    '<a href="https://known.example@wrong.example/">Credentials</a>',
    '<a href="https://known.example\\@wrong.example/">Backslash</a>',
    '<a href="http://insecure.example/">HTTP</a>',
    '<img src="https://tracking.example/pixel">',
    '<base href="https://wrong.example/">',
    '<!-- <a href="https://comment.example/">comment</a> -->',
    '<script>const x = \'<a href="https://script.example/">script</a>\';</script>',
    '<template><a href="https://draft.example/">draft</a></template>',
    '<svg><a href="https://svg.example/">SVG link</a></svg>',
  ].join("");
  assert.deepEqual(campEmailLinks(input), []);
});

test("uses the actual host, bounds the list, and de-duplicates image and text links", () => {
  const first='<a href="https://example.net/path"><img alt="Fake host"></a><a href="https://example.net/path">Trusted.example&#x202e;</a>';
  const many=Array.from({length:50},(_,i)=>'<a href="https://example.net/'+i+'">Destination</a>').join("");
  const result=campEmailLinks(first+many);
  assert.equal(result.length,40);
  assert.deepEqual(result[0],{href:"https://example.net/path",host:"example.net",label:"Trusted.example"});
  assert.deepEqual(campEmailLinks("x".repeat(500001)),[]);
});

test("both mailboxes keep the sandbox and mount explicit browser links separately", () => {
  for(const name of ["CampAliasAdmin","CampInboxAdmin"]){
    const source=readFileSync(new URL("../components/"+name+".tsx",import.meta.url),"utf8");
    assert.match(source,/<CampEmailHtmlView\b/);
    assert.match(source,/<CampEmailLinks\b/);
  }
  const links=readFileSync(new URL("../components/CampEmailLinks.tsx",import.meta.url),"utf8");
  assert.match(links,/target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/);
  assert.doesNotMatch(links,/dangerouslySetInnerHTML|window\.open/);
  assert.match(links, /textDecoration:"underline"/);
  assert.doesNotMatch(links, /btn-secondary/);
});

test("HTML viewer keeps email layout and permits only intentional HTTPS links in a fresh tab",()=>{
  const html=campEmailHtmlView('<table cellpadding="5"><tr><td><a style="font-weight:bold" href="https://reg.usps.com/verify?t=fixture%2B1&amp;mode=2" target="_top" ping="https://example.net" title="Deceptive label">Complete validation</a></td></tr></table><a href="mailto:no@example.net">Not a web link</a>');
  assert.match(html,/<table cellpadding="5">/);
  assert.match(html,/<a style="font-weight:bold" href="https:\/\/reg\.usps\.com\/verify\?t=fixture%2B1&amp;mode=2" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" title="reg.usps.com">Complete validation<\/a>/);
  assert.match(html,/<a>Not a web link<\/a>/);
  assert.doesNotMatch(html,/target="_top"|ping=|Deceptive label/);
});

test("HTML viewer keeps active content and remote images out of the default preview",()=>{
  const content='<meta http-equiv="refresh" content="0;URL=https://example.net"><script>discard</script><form><button>discard</button></form><iframe src="https://example.net"></iframe><svg><a href="https://example.net">discard</a></svg><p onclick="discard()">Keep me</p><img src="https://example.net/pixel" srcset="https://example.net/override 2x" alt="Logo">';
  const view=campEmailHtmlView(content);
  assert.match(view,/default-src 'none'; script-src 'none'/);
  assert.match(view,/img-src data:;/);
  assert.match(view,/form-action 'none'; base-uri 'none';/);
  assert.match(view,/<p>Keep me<\/p>Logo/);
  assert.doesNotMatch(view,/refresh|discard|example.net|srcset|<iframe|<form|<script|<svg/);
  const withImages=campEmailHtmlView(content,true);
  assert.match(withImages,/img-src https: data:;/);
  assert.match(withImages,/<img src="https:\/\/example.net\/pixel" alt="Logo" referrerpolicy="no-referrer">/);
  assert.doesNotMatch(withImages,/srcset|override/);
});
