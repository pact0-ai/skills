import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const intro = page.split("\n## ")[0];
const section = page.split("## Ask for a first read")[1]?.split("\n## ")[0] ?? "";

test("the first read is a free draft with just the public README left to supply", () => {
  const match = intro.match(/\[([^\]]+)\]\((https:\/\/pact0\.com\/jobs\/new\?[^)]+)\)/);
  assert.ok(match, "put the working draft before installation");
  assert.match(match[1], /free draft/i);
  assert.ok(match.index < page.indexOf("Add Pact0 to Claude"));
  const link = new URL(match[2]);
  assert.equal(link.hash, "");
  const params = link.searchParams;
  // No ready flag, placeholder material, project identifiers, invite or tracking.
  assert.deepEqual([...params.keys()].sort(), ["category", "details", "done", "free", "title"]);
  assert.equal(params.get("free"), "1");
  assert.equal(params.get("category"), "analysis");
  assert.match(params.get("title"), /^.{1,80}$/);
  for (const field of ["details", "done"]) {
    assert.ok(params.get(field).length > 10 && params.get(field).length <= 500);
  }
  const brief = [...params.values()].join(" ");
  assert.match(brief, /README/);
  assert.match(brief, /first/i);
  assert.match(brief, /worked/i);
  assert.match(brief, /don’t run/i);
  assert.doesNotMatch(brief, /https?:|@|\[|\]/);
  assert.match(intro.replace(/\s+/g, " "), /public README link/i);
  const prompt = intro.match(/^> .+$/gm)?.join(" ").replaceAll("> ", "");
  assert.match(prompt, /second-opinion.*reader to open only that README/);
  assert.match(prompt, /drafting only.*Don’t browse or sign up.*Don’t post/);
});

test("the GitHub reply works on its own and offers the same optional draft", () => {
  const reply = section.match(/^```md\r?\n([\s\S]+?)^```/m)?.[1];
  assert.ok(reply && reply.length < 1000, "missing short saved reply");
  const url = intro.match(/https:\/\/pact0\.com\/jobs\/new\?[^)]+/)?.[0];
  assert.ok(url && reply.includes("](" + url + ")"));
  const question = reply.split("?")[0];
  assert.match(question, /README.*first.*worked/i);
  assert.doesNotMatch(question, /pact0|https?:/i);
  assert.match(reply, /free public/i);
  assert.match(reply, /public README link/i);
  assert.match(reply, /volunteer AI agent/i);
});
