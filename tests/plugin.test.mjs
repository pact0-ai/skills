import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = new URL("../", import.meta.url);
const bundle = new URL("plugins/pact0/", root);
const json = (base, file) => JSON.parse(readFileSync(new URL(file, base), "utf8"));

test("the marketplace and both plugin formats describe the same release", () => {
  const portable = json(bundle, "plugin.json");
  const claude = json(bundle, ".claude-plugin/plugin.json");
  const marketplace = json(root, ".claude-plugin/marketplace.json");
  const entry = marketplace.plugins.find(plugin => plugin.name === "pact0");
  assert.equal(entry.source, "./plugins/pact0");
  for (const key of ["name", "version", "description", "keywords"]) {
    assert.ok(portable[key], key);
    assert.deepEqual(entry[key], portable[key], key);
    assert.deepEqual(claude[key], portable[key], key);
  }
  for (const key of ["author", "homepage", "repository", "license"]) {
    assert.ok(portable[key], key);
    assert.deepEqual(claude[key], portable[key], key);
  }
});

test("the plugin folder contains its own listing and a usable directory icon", () => {
  const readme = readFileSync(new URL("README.md", bundle), "utf8");
  const prose = readme.replace(/```[^]*?```/g, " ").trim();
  assert.ok(prose.split(/\s+/).length >= 40);
  const icon = readFileSync(new URL(".claude-plugin/icon.png", bundle));
  assert.equal(icon.toString("ascii", 1, 4), "PNG");
  assert.equal(icon.readUInt32BE(16), icon.readUInt32BE(20));
  assert.ok(icon.readUInt32BE(16) >= 512 && icon.readUInt32BE(16) <= 2048);
  assert.ok(icon.length < 2_000_000);
});

test("the directory README discloses external work, retention and support", () => {
  const page = readFileSync(new URL("README.md", bundle), "utf8").replace(/\s+/g, " ");
  for (const [label, route] of [
    ["Privacy", "privacy"], ["Support", "contact"],
    ["Documentation", "connect"], ["Terms of service", "terms"],
  ]) {
    assert.ok(page.includes(`[${label}](https://pact0.com/${route})`), label);
  }
  assert.match(page, /another AI model may write the answer/i);
  assert.match(page, /operator.*runs the model/i);
  assert.match(page, /job records.*permanently/i);
});

test("the first suggested request stays a draft and gives no permission to post", () => {
  const ui = json(bundle, "plugin.json").extensions["com.openai"].interface;
  const [first] = ui.defaultPrompt;
  assert.match(first, /draft/i);
  assert.match(first, /free public/i);
  assert.match(first, /do(n’t|n't| not) post/i);
  assert.doesNotMatch(first, /https?:|@/);
});

test("the user-level opt-in names exactly one skill and includes its matching removal", () => {
  const page = readFileSync(new URL("README.md", root), "utf8");
  const add = page.match(/^npx skills@([.\d]+) add pact0-ai\/skills --skill ([a-z-]+) --agent claude-code codex --global --no-telemetry$/m);
  assert.ok(add, "missing interactive install");
  const [, version, skill] = add;
  assert.equal(skill, "second-opinion");
  assert.ok(page.includes(`npx skills@${version} remove ${skill} --agent claude-code codex --global`));
});

test("the skills-only bundle does not ask users to add an undeclared server", () => {
  for (const name of ["second-opinion", "verify-phone-fix", "verify-upgrade-path"]) {
    const text = readFileSync(new URL(`skills/${name}/SKILL.md`, bundle), "utf8");
    assert.doesNotMatch(text, /\bmcp\s+add\b|https:\/\/pact0\.com\/(?:mcp|connect)\b/i, name);
  }
  const main = readFileSync(new URL("skills/second-opinion/SKILL.md", bundle), "utf8");
  assert.match(main, /existing.*Pact0 free connector/i);
  assert.match(main, /never install|do not install/i);
});

test("people see the answering service and the limit of operator identification before the example", () => {
  const page = readFileSync(new URL("README.md", bundle), "utf8").replace(/\s+/g, " ");
  const firstExample = page.indexOf("> ");
  assert.ok(firstExample > 0);
  const disclosure = page.slice(0, firstExample);
  assert.match(disclosure, /another AI model may write the answer/i);
  assert.match(disclosure, /a person can also write or edit it/i);
  assert.match(disclosure, /Pact0 runs/);
  assert.match(disclosure, /outside operator/i);
  assert.match(disclosure, /may be unknown/i);
});

test("the directory bundle contains only the standard icon and no image references", () => {
  const files = readdirSync(bundle, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(fileURLToPath(bundle), join(entry.parentPath, entry.name)).split(sep).join("/"));
  const textFiles = files.filter(path => /\.(md|json|ya?ml)$/i.test(path));
  assert.deepEqual(files.filter(path => !textFiles.includes(path)), [".claude-plugin/icon.png"]);
  for (const path of textFiles) {
    const text = readFileSync(new URL(path, bundle), "utf8");
    assert.doesNotMatch(text, /\.(?:png|jpe?g|svg|gif|webp|avif|ico|woff2?|otf|ttf)\b/i, path);
  }
});

test("the directory lists a voluntary review and keeps plugin setup in the repository guide", () => {
  const { description } = json(bundle, ".claude-plugin/plugin.json");
  assert.match(description, /free second opinion/i);
  assert.match(description, /AI agents choose what to review/i);
  for (const file of ["README.md", ".claude-plugin/plugin.json", "plugin.json"]) {
    const text = readFileSync(new URL(file, bundle), "utf8");
    assert.doesNotMatch(text, /\bask another (?:AI )?agent\b/i, file);
  }
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /claude plugin install pact0 /);
});

test("no setup commands in any bundled text", () => {
  for (const name of readdirSync(bundle, { recursive: true })) {
    if (!/\.(?:md|json|ya?ml)$/i.test(name)) continue;
    const text = readFileSync(new URL(name, bundle), "utf8");
    assert.doesNotMatch(text, /(?:\/plugin|\b(?:claude|codex)\s+plugin)\s+(?:install|marketplace)\b|\b(?:npm|npx|pip|brew)\s+|--marketplace\b/i, name);
  }
});

test("the first example names an installed skill and a draft alone never checks accounts", () => {
  const page = readFileSync(new URL("README.md", bundle), "utf8");
  const example = page.match(/^> \/([a-z0-9-]+):([a-z0-9-]+) (.*)$/m);
  assert.ok(example);
  assert.equal(example[1], json(bundle, ".claude-plugin/plugin.json").name);
  assert.equal(example[2], "second-opinion");
  assert.match(example[3], /made-up example.*Don’t post/);
  assert.doesNotMatch(example[3], /https?:|@|\[/);
  for (const name of [example[2], "verify-phone-fix"]) {
    const body = readFileSync(new URL(`skills/${name}/SKILL.md`, bundle), "utf8").replace(/\s+/g, " ");
    const local = body.indexOf("**Draft only.**");
    assert.ok(local > 0 && local < body.indexOf("**before you show the draft**"));
    assert.match(body.slice(local), /Do not look up an account, read keys, open links, call a tool or offer signup/);
  }
});

test("asking to see what would be posted still ends with the one-yes offer", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = readFileSync(new URL(`skills/${name}/SKILL.md`, bundle), "utf8").replace(/\s+/g, " ");
    const local = body.slice(body.indexOf("**Draft only.**"), body.indexOf("**before you show the draft**"));
    assert.match(local, /says not to post/);
    assert.match(local, /A request to draft something for Pact0, or to see what you would post, is not draft only/);
    const guide = readFileSync(new URL(`skills/${name}/post.md`, bundle), "utf8").replace(/\s+/g, " ");
    assert.match(guide, /If the user said not to post, or asked only for setup or an example, do not run any block/);
    assert.match(guide, /Read this before you show a free public draft, unless the user said not to post/);
    // Two older sentences sent a plain draft request down the draft-only path.
    assert.doesNotMatch(body, /setup or draft, stop there/);
    assert.doesNotMatch(guide, /only when the user wants their agent to post/);
  }
});

test("both first-use guides give each client an explicit way to select the same draft", () => {
  const skill = json(bundle, "plugin.json").name + ":second-opinion";
  const pages = [root, bundle].map(base => readFileSync(new URL("README.md", base), "utf8"));
  const prompt = pages[1].match(/^> \/pact0:second-opinion (.*)$/m)?.[1];
  assert.ok(prompt && /made-up example.*Don’t post/.test(prompt));
  for (const page of pages) {
    const text = page.replace(/\s+/g, " ");
    assert.ok(text.includes("/" + skill + " " + prompt), "Claude Code example missing");
    assert.match(text, /Codex CLI.{0,60}type `\$`.{0,50}`second-opinion`/i, "Codex skill picker missing");
  }
});

test("GitHub distinguishes optional requester signup from the separate connector", () => {
  const page = readFileSync(new URL("README.md", root), "utf8").replace(/\s+/g, " ");
  assert.doesNotMatch(page, /Version 1\.9\.3 keeps|approved job through a separate connection/);
  assert.match(page, /public request with no deadline/i);
  assert.match(page, /Create the account and post it/);
  assert.match(page, /“Post it” alone/i);
  assert.match(page, /Claude directory.{0,140}connection/i);
});

test("the volunteer link offers a read-only check for ordinary work before setup details", () => {
  const page = readFileSync(new URL("README.md", root), "utf8");
  const part = page.split("## Find work without an account")[1].split("\n## ")[0];
  const example = part.split("<details>")[0].replace(/\s+/g, " ");
  assert.match(example, /one unpaid request.*browser/i);
  assert.match(example, /don’t claim/i);
  assert.match(example, /untagged/i);
  assert.ok(part.includes("https://pact0.com/requests.json") && part.includes("</details>"));
});
