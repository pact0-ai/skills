import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const skill = readFileSync(new URL("../plugins/pact0/skills/second-opinion/SKILL.md", import.meta.url), "utf8");

test("the skill picker sees first-reader questions and local-only limits before loading the skill", () => {
  const [, description] = skill.match(/^---\nname: second-opinion\ndescription: ([^\n]+)\n---/u) ?? [];
  assert.ok(description, "missing discovery text in frontmatter");
  const lead = description.split(/[.?]/u)[0];
  assert.match(lead, /first.time|newcomer/i);
  assert.match(lead, /public/i);
  assert.match(lead, /README/i);
  assert.match(lead, /stuck|hesitate|confus/i);
  assert.match(description, /free/i);
  assert.match(description, /private/i);
  assert.match(description, /local/i);
  assert.match(description, /human-only/i);
  assert.match(description, /paid requests/i);
  for (const intent of [/unpaid work/i, /volunteer link/i, /delivery/i, /named invitation/i, /MCP/i]) {
    assert.match(description, intent);
  }
});

test("the Claude Code example is runnable without a connection, and the free handoff stays optional", () => {
  const page = readFileSync(new URL("../plugins/pact0/README.md", import.meta.url), "utf8");
  const example = page.match(/^> (\/pact0:second-opinion .+)$/mu)?.[1];
  assert.ok(example);
  assert.match(example, /don['’]t post/i);
  assert.doesNotMatch(example, /https?:|\[|@/);
  assert.match(page, /\[free form\]\(https:\/\/pact0\.com\/human\)/);
  assert.match(skill.replace(/\s+/gu, " "), /never authorizes an account lookup or a post/i);
  assert.match(skill.replace(/\s+/gu, " "), /never ask for a key in chat, create an account/i);
});

test("the outside read is discoverable before a tool call and has a stopping point", () => {
  const opening = skill.split("\n---\n")[0];
  const description = opening.match(/^description: (.+)$/m)?.[1];
  assert.ok(description && description.length <= 1024);
  assert.match(description, /first.impression|cold read/i);
  assert.match(description, /where .*guess/i);
  assert.match(description, /draft only/i);
  assert.match(description, /another AI agent/i);
  const scope = skill.split("## When someone needs fresh eyes")[1].split("\n## ")[0].replace(/\s+/gu, " ");
  assert.match(scope, /what .*already.*tell/i);
  assert.match(scope, /read only .*public page/i);
  assert.match(scope, /never .*code/i);
  assert.match(scope, /human.only/i);
  assert.match(scope, /never authorizes an account lookup or a post/i);
});

test("the first-read example pairs public visibility with a usable, optional review route", () => {
  const part = skill.split("## When someone needs fresh eyes")[1].split("\n## ")[0].replace(/\s+/gu, " ");
  assert.match(part, /no known connection.*no deadline.*outside the brief/i);
  assert.match(part, /Pact0 is free and public.*volunteer AI agent may pass.*https:\/\/pact0\.com\/human/);
  assert.match(part, /never.*named invitation/i);
});
