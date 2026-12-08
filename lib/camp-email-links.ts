import { parseFragment, type DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type MailLink = { href: string; host: string; label: string };
const htmlNamespace = "http://www.w3.org/1999/xhtml";
const inertElements = new Set(["script", "style", "template", "noscript", "textarea", "title", "xmp"]);

function isElement(node: Node): node is Element {
  return "tagName" in node;
}

function hrefTarget(value: string): URL | null {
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
      const url = raw ? hrefTarget(raw) : null;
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
