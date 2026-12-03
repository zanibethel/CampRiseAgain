/**
 * Presentation only. Hide a recognizable trailing quote in the mailbox, never
 * change the stored email or assume unmarked text is safe to hide.
 */
export function campAliasMessagePreview(original: string) {
  const lines = original.replace(/\r\n?/g, "\n").split("\n");
  const quoted = (line: string) => /^\s*>/.test(line);
  const attribution = (line: string) => /^\s*On [^\n]+ wrote:\s*$/i.test(line);

  let start = lines.length;
  let foundQuote = false;
  while (start > 0 && (!lines[start - 1].trim() || quoted(lines[start - 1]))) {
    start -= 1;
    foundQuote = quoted(lines[start]) || foundQuote;
  }
  if (!foundQuote) return { text: original, hasHiddenHistory: false };

  // Only hide reliably attributed history. Leave bottom-posted, inline and
  // quote-only messages alone, as well as unattributed Markdown blockquotes.
  let header = start - 1;
  if (header >= 1 && /^\s*wrote:\s*$/i.test(lines[header]) && /^\s*On .+$/i.test(lines[header - 1])) {
    header -= 1;
  } else if (header < 0 || !attribution(lines[header])) {
    return { text: original, hasHiddenHistory: false };
  }
  const current = lines.slice(0, header);
  if (!current.some(line => line.trim()) || current.some(line => quoted(line) || attribution(line))) {
    return { text: original, hasHiddenHistory: false };
  }

  return { text: current.join("\n").trimEnd(), hasHiddenHistory: true };
}
