import assert from "node:assert/strict";
import test from "node:test";
import { campAliasEmailContent } from "../lib/camp-admin-email-html.ts";
import { campAliasMessagePreview } from "../lib/camp-alias-message-preview.ts";

test("three replies show only the new text, without changing the original", () => {
  const first = "Initial test.";
  const second = "Got the test.\r\n\r\nOn Wednesday, Camp wrote:\r\n> " + first;
  const third = "Thanks, that works.\n\nOn Thursday, James wrote:\n> " + second.replace(/\r?\n/g, "\n> ");
  const fourth = "Closed the loop.\n\nOn Friday, Camp wrote:\n> " + third.replace(/\n/g, "\n> ");
  assert.deepEqual([first, second, third, fourth].map(campAliasMessagePreview), [
    { text: "Initial test.", hasHiddenHistory: false },
    { text: "Got the test.", hasHiddenHistory: true },
    { text: "Thanks, that works.", hasHiddenHistory: true },
    { text: "Closed the loop.", hasHiddenHistory: true },
  ]);
  assert.ok(fourth.includes(first));
});

test("preserves inline and bottom-posted answers, even if the final line is quoted", () => {
  for (const text of [
    "On Friday, Camp wrote:\n> Can you open it?\nYes.\n> Can you reply?\nYes again.",
    "On Friday, Camp wrote:\n> Can you open it?\nYes.\n> Anything else?",
    "On Friday, Camp wrote:\n> Can you open it?\n\nYes.",
    "Intro\n> Q1\nInline answer\nOn Friday, Camp wrote:\n> Q2",
  ]) assert.deepEqual(campAliasMessagePreview(text), { text, hasHiddenHistory: false });
});

test("preserves ambiguous content, forward separators, and quote-only messages", () => {
  for (const text of [
    "", "On Friday, Camp wrote:\n> Hello", "Here's a quote from the report:\n> Camp opens soon.",
    "See this:\n\n-----Original Message-----\nFrom: Team\nNew information",
    "A one-line discussion of who wrote:\n> A quote",
  ]) assert.deepEqual(campAliasMessagePreview(text), { text, hasHiddenHistory: false });
});

test("hides a wrapped Gmail attribution with the original still available", () => {
  const text = "Looks good.\n\nOn Fri, Nov 27, Camp <admin@example.org>\nwrote:\n\n> Earlier text.\n> Previous signature.\n";
  assert.deepEqual(campAliasMessagePreview(text), { text: "Looks good.", hasHiddenHistory: true });
});

test("outgoing replies include one current signature, keep the parent headers and do not copy earlier text", () => {
  const signature = "Camp Test Administrator";
  const replies = ["First <draft>", "Second response", "Third response", "Fourth response"];
  for (const [i, draft] of replies.entries()) {
    const parent = i ? "<message-" + i + "@example.org>" : null;
    const content = campAliasEmailContent(draft, signature, parent);
    assert.equal(content.text, draft + "\n\n" + signature);
    assert.equal(content.html.split(signature).length - 1, 1);
    assert.deepEqual(content.headers, parent ? { "In-Reply-To": parent, References: parent } : undefined);
    for (const other of replies.filter((_, j) => j !== i)) assert.ok(!content.html.includes(other));
  }
  assert.match(campAliasEmailContent(replies[0], signature, null).html, /First &lt;draft&gt;/);
  assert.equal(campAliasEmailContent("New", signature, "<bad@\r\nexample.org>").headers, undefined);
});
