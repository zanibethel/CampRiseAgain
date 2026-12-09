import { parseFragment, type DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type MailLink = { href: string; host: string; label: string };
const htmlNamespace = "http://www.w3.org/1999/xhtml";
const inertElements = new Set(["script", "style", "template", "noscript", "textarea", "title", "xmp"]);

function isElement(node: Node): node is Element {
  return "tagName" in node;
}

export function campEmailHttpsTarget(value: string): URL | null {
  const input = value.trim();
  if (!/^https:\/\//i.test(input) || input.length > 8192 ||
      /[\u0000-\u0020\u007f\\]/u.test(input)) return null;
  try {
    const url = new URL(input);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function linkLabel(node: Element): string {
  const pending: Node[] = [...node.childNodes].reverse();
  let label = "";
  while (pending.length && label.length < 240) {
    const next = pending.pop()!;
    if ("value" in next) label += next.value.slice(0, 240);
    if (isElement(next) && next.namespaceURI === htmlNamespace && !inertElements.has(next.tagName)) {
      for (let i = next.childNodes.length - 1; i >= 0; i -= 1) pending.push(next.childNodes[i]);
    }
  }
  return label.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/\s+/gu, " ").trim().slice(0, 100);
}

/** Parse archived email text without DOM execution, fetching, or URL rewriting. */
export function campEmailLinks(html: string): MailLink[] {
  if (!html || html.length > 500_000) return [];
  const pending: Node[] = [...parseFragment(html).childNodes].reverse();
  const links = new Map<string, MailLink>();
  while (pending.length && links.size < 40) {
    const node = pending.pop()!;
    if (!isElement(node) || node.namespaceURI !== htmlNamespace || inertElements.has(node.tagName)) continue;
    if (node.tagName === "a") {
      const raw = node.attrs.find(attr => attr.name === "href" && !attr.namespace)?.value;
      const url = raw ? campEmailHttpsTarget(raw) : null;
      if (url) {
        const label = linkLabel(node) || node.attrs.find(attr => attr.name === "aria-label")?.value
          .replace(/[^\p{L}\p{N}\p{Zs}.,!?-]/gu, " ").trim().slice(0, 100) || "";
        const previous = links.get(url.href);
        if (!previous || (!previous.label && label)) links.set(url.href, {href:url.href, host:url.host, label});
      }
    }
    for (let i = node.childNodes.length - 1; i >= 0; i -= 1) pending.push(node.childNodes[i]);
  }
  return [...links.values()];
}

const tags = new Set(("a abbr b blockquote br caption center cite code col colgroup dd del div dl dt em font h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre s small span strong sub sup table tbody td tfoot th thead tr u ul wbr").split(" "));
const voidTags = new Set(["br","col","hr","img","wbr"]);
const dropContent = new Set(("applet audio button canvas embed form frame frameset iframe input link meta noembed noframes noscript object picture script select source style template textarea title track video xmp").split(" "));
const common = new Set(["style","title","align","valign","dir","lang","width","height","bgcolor","color","face","size","cellpadding","cellspacing","border","rowspan","colspan","start","type"]);

function escape(value:string) {
  return value.replace(/[&<>"']/g, ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]!));
}

export function campEmailHtmlView(raw:string, loadRemoteImages=false):string {
  if(!raw || raw.length>500_000) return "";
  const csp="default-src 'none'; script-src 'none'; object-src 'none'; "+
    "style-src 'unsafe-inline'; img-src "+(loadRemoteImages?"https: data:":"data:")+"; "+
    "font-src 'none'; media-src 'none'; frame-src 'none'; connect-src 'none'; "+
    "form-action 'none'; base-uri 'none';";
  const output:string[]=[];
  function render(node:Node,depth:number) {
    if(depth>64)return;
    if("value" in node){output.push(escape(node.value));return;}
    if(!("tagName" in node)||node.namespaceURI!==htmlNamespace||dropContent.has(node.tagName))return;
    const tag=node.tagName;
    if(!tags.has(tag)){
      for(const child of node.childNodes)render(child,depth+1);
      return;
    }
    const attr=(name:string)=>node.attrs.find(x=>!x.namespace&&x.name===name)?.value??"";
    const attrs=node.attrs.filter(x=>!x.namespace&&common.has(x.name)&&x.value.length<=4096&&!(tag==="a"&&x.name==="title"))
      .map(({name,value})=>name+'="'+escape(value)+'"');
    if(tag==="a"){
      const url=campEmailHttpsTarget(attr("href"));
      if(url){
        attrs.push('href="'+escape(url.href)+'"','target="_blank"','rel="noopener noreferrer"','referrerpolicy="no-referrer"');
        attrs.push('title="'+escape(url.host)+'"');
      }
    }else if(tag==="img"){
      const src=attr("src");
      const dataImage=/^data:image\/(?:png|gif|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(src);
      const url=loadRemoteImages?campEmailHttpsTarget(src):null;
      const alt=attr("alt").slice(0,300);
      if(!dataImage&&!url){if(alt)output.push(escape(alt));return;}
      attrs.push('src="'+escape(dataImage?src:url!.href)+'"','alt="'+escape(alt)+'"','referrerpolicy="no-referrer"');
    }
    output.push("<"+tag+(attrs.length?" "+attrs.join(" "):"")+">");
    if(!voidTags.has(tag)){
      for(const child of node.childNodes)render(child,depth+1);
      output.push("</"+tag+">");
    }
  }
  for(const node of parseFragment(raw).childNodes)render(node,0);
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="'+csp+
    '"><style>body{margin:12px;font-family:Arial,Helvetica,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}a[href]{color:#174f9e;text-decoration:underline}a:focus-visible{outline:2px solid #174f9e;outline-offset:2px}</style></head><body>'+output.join("")+'</body></html>';
}
