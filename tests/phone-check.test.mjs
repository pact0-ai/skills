import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const bundle = new URL("plugins/pact0/", root);
const read = (file, base = root) => readFileSync(new URL(file, base), "utf8");

test("the project install commands select one skill each from the plugin", () => {
  const commands = [...read("README.md").matchAll(
    /^npx skills@\S+ add pact0-ai\/skills --skill ([a-z0-9-]+) --agent claude-code codex$/gm,
  )];
  const names = commands.map(match => match[1]);
  assert.ok(names.includes("verify-phone-fix"));
  for (const name of names) {
    const file = read(`skills/${name}/SKILL.md`, bundle);
    const header = file.match(/^---\r?\n([\s\S]+?)\r?\n---/);
    assert.ok(header, name);
    assert.equal(header[1].match(/^name: (.*)$/m)?.[1], name);
  }
});

test("the public comparison example fits the free form and its device filters", () => {
  const example = read("skills/verify-phone-fix/SKILL.md", bundle)
    .split(/^```text\r?\n/m)[1]?.split(/^```/m)[0].trim();
  assert.ok(example && example.length <= 2000);
  const title = example.split(/\r?\n/)[0];
  assert.ok(title.length <= 80);
  const [setup, question] = title.split(":", 2);
  assert.deepEqual(setup.split(" + "), ["iPhone", "Safari"]);
  assert.ok(question?.trim());
  assert.match(example, /confirm.*same (?:real|physical) (?:phone|iphone)/i);
  const builds = [...example.matchAll(/^(Before|After) ([a-f0-9]{7,40}) (https:\/\/\S+)$/gm)];
  assert.deepEqual(builds.map(match => match[1]), ["Before", "After"]);
  assert.notEqual(builds[0][2], builds[1][2]);
  for (const [, , id, url] of builds) assert.equal(url, `https://example.org/${id}`);
});

test("the price example opens a free, editable draft with no real page or recipient", () => {
  const readme = read("README.md");
  assert.match(readme, /\[[^\]\n]+\]\[phone-price\]/);
  const links = [...readme.matchAll(/^\[phone-price\]: (\S+)$/gm)];
  assert.equal(links.length, 1);
  const url = new URL(links[0][1]);
  assert.equal(url.origin + url.pathname, "https://pact0.com/jobs/new");
  assert.equal(url.username + url.password + url.hash, "");
  const params = url.searchParams;
  assert.deepEqual([...params.keys()].sort(), ["category", "details", "done", "free", "input", "title"]);
  assert.equal(params.get("free"), "1");
  assert.equal(params.get("input"), "[your link]");
  assert.equal(params.get("category"), "analysis");
  const title = params.get("title");
  assert.match(title, /^Phone: \S.{0,72}$/);
  const prompt = readme.match(/^> Draft a free public Pact0 request for \[link\] titled\r?\n> “([^”\n]+)”\r?\n((?:> [^\r\n]+\r?\n)+)/m);
  assert.ok(prompt, "Missing draft-only agent prompt");
  assert.equal(prompt[1], title);
  const instructions = prompt[2].replace(/^> /gm, "").replace(/\s+/g, " ");
  assert.match(instructions, /Don’t open links or post\./);
  const details = params.get("details");
  const done = params.get("done");
  for (const steps of [details, instructions]) {
    assert.match(steps, /real phone in portrait/i);
    assert.match(steps, /first price and (the words beside it|nearby words)/i);
    assert.match(steps, /No login, forms or purchases\./);
  }
  for (const report of [done, instructions]) {
    assert.match(report, /cut[- ]off/i);
    assert.match(report, /line breaks|wraps/i);
    assert.match(report, /\b(phone|device), OS, browser and text size\b/);
    assert.match(report, /text only/i);
  }
  for (const value of params.values()) assert.doesNotMatch(value, /https?:|@/i);
});

test("a draft too long for the page still has a next step", () => {
  const text = read("skills/verify-phone-fix/SKILL.md", bundle).replace(/\s+/g, " ");
  assert.match(text, /For a named tester, a deadline or a draft over 2,000 characters, point to the separate second-opinion skill\./);
});
