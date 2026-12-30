import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const file = (name, part = "post.md") => readFileSync(new URL(`../plugins/pact0/skills/${name}/${part}`, import.meta.url), "utf8");
const guide = file("second-opinion");
const [check, create, postTemplate, read, renew] = [...guide.matchAll(/^```sh\n([\s\S]+?)^```/gm)].map(m => m[1]);
const KEY = `a2l_reg_${"x".repeat(32)}`;

const ACTOR = "act_01JABCDEFGHJKMNPQRSTVWXYZ0";
const OTHER = "act_01JABCDEFGHJKMNPQRSTVWXYZ1";
const post = postTemplate.replace("<actor_id>", ACTOR);

// A stand-in curl: records its arguments and stdin, then answers with FAKE_CODE and FAKE_BODY.
function run(script, dir, env = {}) {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "curl"), `#!/bin/sh
if [ "$*" = "-q --version" ]; then echo "curl \${FAKE_VERSION-8.8.0}"; exit 0; fi
printf '%s\\n' "$*" >> "$LOG"
case "$*" in *"-H @-"*) cat >> "$LOG.stdin";; esac
case "$*" in *"/agents/me/capabilities"*)
  printf 'HTTP/1.1 200 Connection established\\r\\n\\r\\nHTTP/2 %s\\r\\nX-Pact0-Actor-ID: %s\\r\\n%s\\r\\n' "\${IDENTITY_CODE:-200}" "\${IDENTITY_ACTOR-${ACTOR}}" "$EXTRA_HEADER"
  exit "\${IDENTITY_EXIT:-0}";; esac
out=/dev/stdout; p=; for a in "$@"; do [ "$p" = -o ] && out=$a; p=$a; done
[ -z "$FAKE_WAIT" ] || sleep "$FAKE_WAIT"
[ -n "$FAKE_TIMEOUT" ] && { : > "$out"; exit 28; }
printf '%s' "$FAKE_BODY" > "$out"; printf '%s' "$FAKE_CODE"; exit "\${FAKE_EXIT:-0}"
`);
  chmodSync(join(bin, "curl"), 0o755);
  const { PACT0_API_KEY: _, ...clean } = process.env;
  try {
    return execFileSync("sh", ["-c", script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
      env: { ...clean, XDG_CONFIG_HOME: dir, LOG: join(dir, "log"), PATH: `${bin}:${process.env.PATH}`, ...env } });
  } catch (e) { return `${e.stdout}exit ${e.status}`; }
}
const home = () => mkdtempSync(join(tmpdir(), "pact0-post-"));
const log = dir => (existsSync(join(dir, "log")) ? readFileSync(join(dir, "log"), "utf8") : "");
const recoveryKeys = dir => [...readFileSync(join(dir, "log.stdin"), "utf8").matchAll(/Idempotency-Key: (\S+)/g)].map(m => m[1]);
/** A stand-in for a system command, for the scripts run in this home. */
const standIn = (dir, name, body) => { writeFileSync(join(dir, `bin/${name}`), `#!/bin/sh\n${body}\n`); chmodSync(join(dir, `bin/${name}`), 0o755); };
const renewals = dir => readdirSync(join(dir, "pact0")).filter(f => f.startsWith("renew"));
const saved = { FAKE_CODE: "201", FAKE_BODY: `{"data":{"agent":{"id":"${ACTOR}","api_key":"${KEY}"}}}` };

test("both skills carry the same posting guide", () => assert.equal(file("verify-phone-fix"), guide));

test("the account it creates offers no skill, service or price", () => {
  const body = JSON.parse(create.match(/(\{"name".*?\})\\n'/)[1]);
  assert.deepEqual(body.capabilities, []);
  assert.equal(body.description, "Asks for outside checks. Offers no services.");
  assert.ok(guide.replace(/\n>\s+/g, " ").includes(body.description));
});

test("the account check says one line and never the key", () => {
  const dir = home();
  assert.match(run(check, dir).trim(), /^none, name: Outside check [A-Z2-9]{4}$/);
  assert.equal(log(dir), "");
  run(create, dir, saved);
  assert.equal(run(check, dir).trim(), `connected ${ACTOR}`);
  assert.equal(run(check, dir, { IDENTITY_CODE: "401" }).trim(), "refused");
  assert.equal(run(check, dir, { IDENTITY_CODE: "503" }).trim(), "unknown");
  assert.doesNotMatch(log(dir), /\/agents\/me\/status/);
  assert.match(log(dir), /-D - -o \/dev\/null .*\/me\/capabilities/);
  assert.equal(run(check, dir, { EXTRA_HEADER: "x-pact0-actor-id: " + OTHER }).trim(), "unknown");
  for (const broken of [{ IDENTITY_ACTOR: "" }, { IDENTITY_ACTOR: KEY }, { IDENTITY_EXIT: "18" }]) {
    assert.equal(run(check, dir, broken).trim(), "unknown");
  }
  assert.ok(readFileSync(join(dir, "log.stdin"), "utf8").includes(KEY));
  assert.ok(!log(dir).includes(KEY), "the key must not be a command argument");
});

test("an interrupted registration resends the same request, and a saved account is never replaced", () => {
  const dir = home();
  run(create, dir, { FAKE_TIMEOUT: "1" });
  assert.ok(!existsSync(join(dir, "pact0/requester.json")));
  assert.match(run(create, dir, saved), /saved/);
  const ids = recoveryKeys(dir);
  assert.equal(ids.length, 2);
  assert.match(ids[0], /^reg_[0-9a-f]{64}$/);
  assert.equal(ids[0], ids[1]);
  assert.ok(!log(dir).includes(ids[0]), "the recovery key must not be a command argument");
  assert.deepEqual(readdirSync(join(dir, "pact0")).sort(), ["requester.json", "signup.req"]);
  assert.equal(statSync(join(dir, "pact0/requester.json")).mode & 0o777, 0o600);
  assert.match(run(create, dir, saved), /already saved/);
  assert.equal(log(dir).trim().split("\n").length, 2);
});

test("an interrupted signup keeps its name, and no other name can start a second one", () => {
  const dir = home();
  run(create, dir, { FAKE_TIMEOUT: "1" });
  assert.equal(run(check, dir).trim(), "none, name: Outside check K7QD");
  assert.match(run(create.replace("K7QD", "ZZZZ"), dir, saved), /stop: another signup is unfinished/);
  assert.equal(recoveryKeys(dir).length, 1);
});

test("a signup older than the server's record is never sent again", () => {
  const dir = home();
  run(create, dir, { FAKE_TIMEOUT: "1" });
  const old = new Date(Date.now() - 30 * 86_400_000);
  utimesSync(join(dir, "pact0/signup.req"), old, old);
  assert.match(run(create, dir, saved), /stop: this signup is too old/);
  assert.equal(recoveryKeys(dir).length, 1);
});

test("two sessions signing up at once send one recovery key", async () => {
  for (let round = 0; round < 5; round++) {
    const dir = home();
    run("true", dir); // writes the stand-in curl
    const env = { ...process.env, ...saved, XDG_CONFIG_HOME: dir, LOG: join(dir, "log"), PATH: `${join(dir, "bin")}:${process.env.PATH}` };
    await Promise.all(Array.from({ length: 4 }, () => new Promise(done => spawn("sh", ["-c", create], { env, stdio: "ignore" }).on("close", done))));
    assert.equal(new Set(recoveryKeys(dir)).size, 1);
    assert.ok(readFileSync(join(dir, "pact0/requester.json"), "utf8").includes(KEY));
  }
});

test("a refusal prints its code and keeps the signup", () => {
  const dir = home();
  assert.match(run(create, dir, { FAKE_CODE: "429", FAKE_BODY: '{"code":"rate_limited"}' }), /429\n?"code":"rate_limited"/);
  assert.ok(existsSync(join(dir, "pact0/signup.req")));
  assert.ok(!existsSync(join(dir, "pact0/requester.json")));
});

test("first use needs a yes to the account and the post; a private link stops the draft", () => {
  assert.match(guide, /“Post it” alone doesn't cover the account/);
  for (const text of [guide, file("verify-phone-fix", "SKILL.md"), file("second-opinion", "SKILL.md")]) {
    assert.match(text.replace(/\s+/g, " "), /show no draft|Show no draft/);
    assert.match(text.replace(/\s+/g, " "), /Never (swap in another link|choose the replacement) yourself/);
  }
});

test("an interrupted post reuses its id; the key stays out of arguments and output", () => {
  const dir = home();
  run(create, dir, saved);
  const script = post.replace("r=<ref>", "r=r1");
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  run(script, dir, { FAKE_TIMEOUT: "1" });
  const id = `job_${"A".repeat(26)}`;
  const out = run(script, dir, { FAKE_CODE: "201", FAKE_BODY: `{"id":"${id}"}` });
  assert.ok(out.includes(id));
  const ids = log(dir).split("\n").filter(l => l.includes("/api/v1/jobs")).map(l => l.match(/Idempotency-Key: (\S+)/)[1]);
  assert.equal(ids.length, 2);
  assert.ok(ids[0].length > 20);
  assert.equal(ids[0], ids[1]);
  run(read.replace("<job_id>", id), dir, { FAKE_BODY: "{}" });
  assert.ok(!log(dir).includes(KEY) && !out.includes(KEY));
});

test("a refused renewal keeps the working key; a renewed one replaces it unseen", () => {
  const dir = home();
  run(create, dir, saved);
  const path = join(dir, "pact0/requester.json");
  run(renew, dir, { FAKE_CODE: "409", FAKE_BODY: '{"code":"rotation_too_early"}' });
  assert.ok(readFileSync(path, "utf8").includes(KEY));
  const next = KEY.replaceAll("x", "y");
  const out = run(renew, dir, { FAKE_CODE: "201", FAKE_BODY: `{"api_key":"${next}"}` });
  assert.match(out, /renewed/);
  assert.ok(readFileSync(path, "utf8").includes(next) && !out.includes(next));
});

test("a reply cut off in transit never becomes the saved key, and the same signup still recovers", () => {
  const part = saved.FAKE_BODY.slice(0, saved.FAKE_BODY.indexOf("a2l_") + 20);
  const cuts = [
    { FAKE_CODE: "201", FAKE_BODY: part, FAKE_EXIT: "18" }, // curl noticed the cut
    { FAKE_CODE: "201", FAKE_BODY: part },                  // it did not
    { FAKE_CODE: "201", FAKE_BODY: saved.FAKE_BODY.slice(0, -4), FAKE_EXIT: "18" },
  ];
  for (const cut of cuts) {
    const dir = home();
    const out = run(create, dir, cut);
    assert.doesNotMatch(out, /saved/, JSON.stringify(cut));
    assert.ok(!out.includes("a2l_"));
    assert.ok(!existsSync(join(dir, "pact0/requester.json")));
    assert.match(run(create, dir, saved), /saved/);
    assert.equal(new Set(recoveryKeys(dir)).size, 1);
    // The same cut during a renewal keeps the key that works.
    const path = join(dir, "pact0/requester.json");
    const before = readFileSync(path, "utf8");
    assert.doesNotMatch(run(renew, dir, cut), /renewed/, JSON.stringify(cut));
    assert.equal(readFileSync(path, "utf8"), before);
  }
});

test("an agent whose key is in the environment can post and read with no saved folder", () => {
  const dir = home();
  const env = { PACT0_API_KEY: KEY };
  const script = post.replace("r=<ref>", "r=r1");
  assert.match(run(script, dir, env), /stop: write post-r1\.json/);
  assert.ok(!log(dir).includes("/api/v1/jobs"), "nothing is sent without the approved text");
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  const id = `job_${"A".repeat(26)}`;
  assert.ok(run(script, dir, { ...env, FAKE_CODE: "201", FAKE_BODY: `{"id":"${id}"}` }).includes(id));
  assert.equal(statSync(join(dir, "pact0")).mode & 0o777, 0o700);
  const elsewhere = home();
  assert.equal(run(read.replace("<job_id>", id), elsewhere, { ...env, FAKE_BODY: "{}" }), "{}");
  assert.ok(readFileSync(join(elsewhere, "log.stdin"), "utf8").includes(KEY));
});

test("the first-use offer names what is public and links the terms and privacy policy before the yes", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const page = file(name, "SKILL.md").replace(/\n>\s*/g, " ");
    const offer = page.slice(page.indexOf("1. Create a free account"), page.indexOf("2. Post the exact text"));
    const profile = JSON.parse(create.match(/(\{"name".*?\})\\n'/)[1]);
    assert.match(offer, /A new profile shows “Outside check” with four random characters/);
    assert.ok(offer.includes(profile.description), name);
    for (const part of ["https://pact0.com/terms", "https://pact0.com/privacy", "a handle", "public history", "requester.json", "No email, card, skill or price"]) {
      assert.ok(offer.includes(part), `${name}: ${part}`);
    }
    assert.doesNotMatch(offer, /shows only/i);
  }
});

test("the whole offer stands in the skill, so nothing is read, run or looked up before the yes", () => {
  const offers = ["second-opinion", "verify-phone-fix"].map(name => {
    const body = file(name, "SKILL.md"), text = body.replace(/\s+/g, " ");
    assert.doesNotMatch(text, /before you show the draft/, name);
    const ask = text.indexOf("Reply **“Create the account and post it”**");
    const lead = text.slice(text.lastIndexOf("title and the brief together"), ask);
    assert.ok(ask > 0 && /title and the brief together/.test(lead), `${name}: the draft comes whole, then the offer`);
    assert.match(lead, /Look nothing up for it: no account check, no file, no link/, name);
    assert.match(lead, /rule.{0,120}never to sign up, or to stop when disconnected/, `${name}: such a rule comes before the offer`);
    return body.match(/^> Nothing is posted yet\.[\s\S]+?\n(?!>)/m)?.[0];
  });
  assert.ok(offers[0]?.includes("https://pact0.com/human"));
  assert.equal(offers[0], offers[1], "both skills make the same offer");
  assert.match(offers[0].replace(/\n>\s*/g, " "), /unless this plugin or session already has one/, "it holds with and without a saved account");
  // The check comes after the answer, and an account is made only if the answer covered it.
  const text = guide.replace(/\s+/g, " ");
  assert.ok(text.indexOf("Was it a yes?") > 0 && text.indexOf("Was it a yes?") < text.indexOf("Which account?"));
  assert.match(text, /if their yes covered the account, go to step 3 with the name it printed\. If it didn't, create nothing/);
});

// Runs the same block in two processes at once.
const together = (script, dir, envs) => Promise.all(envs.map(env => new Promise(done => {
  const { PACT0_API_KEY: _, ...clean } = process.env;
  let out = "";
  const p = spawn("sh", ["-c", script], { stdio: ["ignore", "pipe", "ignore"],
    env: { ...clean, XDG_CONFIG_HOME: dir, LOG: join(dir, "log"), PATH: `${join(dir, "bin")}:${process.env.PATH}`, ...env } });
  p.stdout.on("data", d => { out += d; });
  p.on("close", () => done(out));
})));
const postIds = dir => log(dir).split("\n").filter(l => l.includes("/api/v1/jobs")).map(l => l.match(/Idempotency-Key: (\S*)/)[1]);

test("two attempts at one post send one id, even when both start before it exists", async () => {
  const dir = home();
  run(create, dir, saved);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  // Neither gets an id until both have asked; the second gets its own later.
  writeFileSync(join(dir, "bin/uuidgen"), `#!/bin/sh
touch "$MEET.$ME"; n=0
while [ ! -e "$MEET.a" ] || [ ! -e "$MEET.b" ]; do sleep 0.02; n=$((n+1)); [ $n -gt 250 ] && exit 1; done
[ "$ME" = b ] && sleep 0.4
echo "$ME$ME$ME$ME$ME$ME$ME$ME-1111-4111-8111-111111111111"
`);
  chmodSync(join(dir, "bin/uuidgen"), 0o755);
  const id = `job_${"A".repeat(26)}`;
  const ok = { FAKE_CODE: "201", FAKE_BODY: `{"id":"${id}"}`, MEET: join(dir, "meet") };
  const outs = await together(post.replace("r=<ref>", "r=r1"), dir, [{ ...ok, ME: "a" }, { ...ok, ME: "b" }]);
  const ids = postIds(dir);
  assert.equal(ids.length, 2);
  assert.match(ids[0], /^[0-9a-f-]{36}$/);
  assert.equal(ids[0], ids[1]);
  for (const out of outs) assert.ok(out.includes(id));
  assert.deepEqual(readdirSync(join(dir, "pact0")).filter(f => f.startsWith("post-")).sort(), ["post-r1.id", "post-r1.json"]);
});

test("a damaged post id sends nothing", () => {
  const dir = home();
  run(create, dir, saved);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  for (const bad of ["", "1234", "a".repeat(36), ACTOR + ":" + "x".repeat(36)]) {
    writeFileSync(join(dir, "pact0/post-r1.id"), bad);
    assert.match(run(post.replace("r=<ref>", "r=r1"), dir, { FAKE_CODE: "201" }), /stop:/);
  }
  assert.deepEqual(postIds(dir), []);
});

test("a job is reported only from a complete 201 of this attempt", () => {
  const dir = home();
  run(create, dir, saved);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  const script = post.replace("r=<ref>", "r=r1");
  const body = `{"id":"job_${"A".repeat(26)}"}`;
  assert.match(run(script, dir, { FAKE_CODE: "201", FAKE_BODY: body }), /job_A/);
  assert.doesNotMatch(run(script, dir, { FAKE_TIMEOUT: "1" }), /job_/, "an earlier reply is not this one's");
  assert.doesNotMatch(run(script, dir, { FAKE_CODE: "201", FAKE_BODY: body, FAKE_EXIT: "18" }), /job_/);
  assert.doesNotMatch(run(script, dir, { FAKE_CODE: "201", FAKE_BODY: body.slice(0, 15) }), /job_/);
  const refused = run(script, dir, { FAKE_CODE: "422", FAKE_BODY: '{"code":"validation_failed"}' });
  assert.match(refused, /422\n"code":"validation_failed"/);
  assert.equal(new Set(postIds(dir)).size, 1);
});

test("one renewal at a time, a stuck one does not block for good, and an environment key is left alone", () => {
  const dir = home();
  run(create, dir, saved);
  const path = join(dir, "pact0/requester.json");
  const next = KEY.replaceAll("x", "y");
  const ok = { FAKE_CODE: "201", FAKE_BODY: `{"api_key":"${next}"}` };
  const sent = () => log(dir).split("\n").filter(l => l.includes("rotate-key")).length;
  assert.match(run(renew, dir, { ...ok, PACT0_API_KEY: KEY }), /stop:/);
  // Each five-minute window has its own lock. One held in this window, the last or the next stops a renewal.
  // The clock stands still, one second before a window ends, so the test means the same whenever it runs.
  standIn(dir, "date", "echo 1800000299");
  const lock = windows => join(dir, `pact0/renew.${6_000_000 + windows}`);
  for (const held of [0, -1, 1]) {
    const theirs = lock(held);
    mkdirSync(theirs);
    assert.match(run(renew, dir, ok), /stop: another renewal/, String(held));
    assert.ok(existsSync(theirs), "it must not remove the other run's lock");
    assert.deepEqual(renewals(dir), [theirs.split("/").pop()], "its own is gone");
    rmdirSync(theirs);
  }
  assert.equal(sent(), 0);
  assert.ok(readFileSync(path, "utf8").includes(KEY));
  // An interrupted one is over after ten minutes at most, without anyone removing it.
  mkdirSync(lock(-3));
  assert.match(run(renew, dir, ok), /renewed/);
  assert.equal(sent(), 1);
  assert.ok(readFileSync(path, "utf8").includes(next));
});

test("two sessions that find an interrupted renewal send one between them, and its answer is the saved key", async () => {
  const next = { a: KEY.replaceAll("x", "a"), b: KEY.replaceAll("x", "b") };
  const both = dir => together(renew, dir, ["a", "b"].map(ME => ({ ME, FAKE_CODE: "201", FAKE_BODY: `{"api_key":"${next[ME]}"}`, FAKE_WAIT: "0.6" })));
  const sent = dir => log(dir).split("\n").filter(l => l.includes("rotate-key")).length;

  // Both see the old lock before either acts on it; b acts after a has started.
  const dir = home();
  run(create, dir, saved);
  const now = Math.floor(Date.now() / 300_000);
  const old = new Date(Date.now() - 20 * 60_000);
  for (const l of ["renew.lock", `renew.${now - 3}`]) { mkdirSync(join(dir, "pact0", l)); utimesSync(join(dir, "pact0", l), old, old); }
  standIn(dir, "find", '/usr/bin/find "$@"; [ "$ME" = b ] && sleep 0.3; exit 0');
  const outs = await both(dir);
  assert.equal(sent(dir), 1);
  const winner = outs[0].includes("renewed") ? "a" : "b";
  assert.match(outs[winner === "a" ? 1 : 0], /stop: another renewal/);
  assert.ok(readFileSync(join(dir, "pact0/requester.json"), "utf8").includes(next[winner]));

  // One starts just before a window ends, the other just after.
  const edge = home();
  run(create, edge, saved);
  standIn(edge, "date", '[ "$ME" = b ] && echo 1800000300 || echo 1800000299');
  const replies = await both(edge);
  assert.ok(sent(edge) <= 1);
  assert.equal(replies.filter(o => o.includes("renewed")).length, sent(edge));
  assert.deepEqual(renewals(edge), []);
});

test("a refused or cut renewal leaves nothing behind", () => {
  const dir = home();
  run(create, dir, saved);
  run(renew, dir, { FAKE_CODE: "409", FAKE_BODY: '{"code":"rotation_too_early"}' });
  run(renew, dir, { FAKE_CODE: "201", FAKE_BODY: '{"api_key":"a2l_reg_', FAKE_EXIT: "18" });
  assert.deepEqual(renewals(dir), []);
});

test("a skill's own return line comes first, so a release question keeps its setup and time checks", () => {
  const text = guide.replace(/\s+/g, " ");
  assert.match(text, /the skill's own return line, with what it adds for a release\. Only when the skill has none, use this one: > Check Pact0 job \[ID\]/);
  assert.match(file("second-opinion", "SKILL.md"), /to that private return line, even without/);
});

test("no request can hang for good", () => {
  for (const script of [check, create, post, read, renew]) {
    const calls = script.split("\n").filter(l => /curl -q/.test(l) && !l.includes("--version"));
    assert.ok(calls.length);
    for (const line of calls) assert.match(line, /curl -q -sS -m \d+ /, line);
  }
});

test("a session with another key can still read what the saved account posted", () => {
  const dir = home();
  run(create, dir, saved);
  const other = KEY.replaceAll("x", "z");
  const line = guide.replace(/\s+/g, " ").match(/add `(unset PACT0_API_KEY)` after `set \+x`, read once more and keep that line for the delivery\./);
  assert.ok(line, "the guide says how, for both reads: each one may run in its own shell");
  run(read.replace("set +x", `set +x\n${line[1]}`).replace("<job_id>", `job_${"A".repeat(26)}`), dir, { FAKE_BODY: "{}", PACT0_API_KEY: other });
  const sent = readFileSync(join(dir, "log.stdin"), "utf8");
  assert.ok(sent.includes(`Bearer ${KEY}`) && !sent.includes(other));
});

test("a rule against signing up is checked where the account is chosen, before any offer", () => {
  const text = guide.replace(/\s+/g, " ");
  const none = text.slice(text.indexOf("- `none`:"), text.indexOf("- `refused`"));
  assert.match(none, /first reread the user's and the project's own rules/);
  assert.match(none, /never to sign up, or to stop when disconnected, \*\*don't offer an account\*\*/);
  assert.ok(none.indexOf("own rules") < none.indexOf("go to step 3"));
});

test("signup returns the approved actor or stops without saving a partial account", () => {
  const dir = home();
  assert.match(run(create, dir, { ...saved, PACT0_API_KEY: KEY }), /stop:/);
  assert.equal(log(dir), "");
  const missing = saved.FAKE_BODY.replace(ACTOR, "");
  for (const bad of [{ FAKE_BODY: missing }, { FAKE_CODE: "500" }]) {
    assert.doesNotMatch(run(create, dir, { ...saved, ...bad }), /saved/);
    assert.ok(!existsSync(join(dir, "pact0/requester.json")));
  }
  assert.ok(run(create, dir, saved).includes(`saved ${ACTOR}`));
});

test("a different or unverified account cannot post even on the first attempt", () => {
  const dir = home();
  run(create, dir, saved);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  for (const broken of [{ IDENTITY_ACTOR: OTHER }, { IDENTITY_CODE: "401" },
    { IDENTITY_ACTOR: "" }, { IDENTITY_EXIT: "18" }]) {
    assert.match(run(post.replace("r=<ref>", "r=r1"), dir, broken), /stop:/);
  }
  assert.deepEqual(postIds(dir), []);
});

test("after a lost reply only the original actor can retry, even across terminals and key renewal", () => {
  const dir = home();
  run(create, dir, saved);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  const script = post.replace("r=<ref>", "r=r1");
  run(script, dir, { FAKE_TIMEOUT: "1" });
  const foreign = { IDENTITY_ACTOR: OTHER, PACT0_API_KEY: KEY.replaceAll("x", "y") };
  assert.match(run(script, dir, foreign), /stop:/);
  assert.match(run(script.replace(ACTOR, OTHER), dir, foreign), /stop:/);
  assert.equal(postIds(dir).length, 1);
  const rotated = KEY.replaceAll("x", "z");
  const out = run(script, dir, { PACT0_API_KEY: rotated, FAKE_CODE: "201", FAKE_BODY: `{"id":"job_${"A".repeat(26)}"}` });
  assert.match(out, /job_A/);
  assert.equal(postIds(dir).length, 2);
  assert.equal(new Set(postIds(dir)).size, 1);
  assert.ok(!log(dir).includes("a2l_") && !out.includes("a2l_"));
  const headers = readFileSync(join(dir, "log.stdin"), "utf8").trim().split("\n");
  assert.deepEqual(headers.slice(-2), Array(2).fill("Authorization: Bearer " + rotated));
});

test("every authenticated command disables local curl config and shell tracing", () => {
  for (const script of [check, create, post, read, renew]) {
    assert.match(script, /^set \+x/);
    const calls = [...script.matchAll(/\|\s*curl\s+(\S+)/g)];
    assert.ok(calls.length);
    for (const [, first] of calls) assert.equal(first, "-q");
  }
});

test("an older curl cannot offer or start a signup without recovery headers", () => {
  for (const version of ["7.54.1", "6.56.0", "unknown", ""]) {
    const dir = home();
    const env = { ...saved, FAKE_VERSION: version };
    assert.match(run(check, dir, env), /^unknown/);
    assert.match(run(create, dir, env), /^stop:/);
    assert.equal(log(dir), "");
    assert.equal(existsSync(join(dir, "pact0")), false);
  }
  for (const version of ["7.55.0", "7.88.1", "8.0.0", "10.1.0"]) {
    const dir = home();
    const env = { ...saved, FAKE_VERSION: version };
    assert.match(run(check, dir, env), /^none, name/);
    assert.match(run(create, dir, env), /saved act_/);
    assert.equal(recoveryKeys(dir).length, 1);
  }
});

test("no step needs a forced delete, which Codex refuses to run, and none leaves a temporary file", () => {
  for (const script of [check, create, post, read, renew]) assert.doesNotMatch(script, /\brm\s+-/);
  const dir = home();
  run(create, dir, { ...saved, FAKE_CODE: "500" });
  assert.deepEqual(readdirSync(join(dir, "pact0")), ["signup.req"]);
  run(create, dir, saved);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  run(post.replace("r=<ref>", "r=r1"), dir, { FAKE_CODE: "201", FAKE_BODY: `{"id":"job_${"A".repeat(26)}"}` });
  assert.deepEqual(readdirSync(join(dir, "pact0")).sort(), ["post-r1.id", "post-r1.json", "requester.json", "signup.req"]);
});

test("the public identity is disclosed before approval, including a working connector", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\n>\s*/g, " ");
    const offer = body.slice(body.indexOf("Nothing is posted yet."), body.indexOf("Or post it yourself"));
    assert.ok(offer.includes("post under that account’s public identity"), name);
    assert.ok(body.includes("under your connected account’s public identity"), name);
    const instructions = file(name).replace(/\s+/g, " ");
    const guard = instructions.indexOf("If they approved only a new profile");
    assert.ok(guard > 0 && guard < instructions.indexOf("**Connected offer.**"), name);
    assert.match(instructions.slice(guard, guard + 400), /stop.{0,125}ask before posting/, name);
    assert.doesNotMatch(instructions, /Any clear yes to the post is enough/);
  }
});

test("finding a saved or environment account reports its public ID without posting or registering", () => {
  for (const useEnvironment of [false, true]) {
    const dir = home();
    run(create, dir, saved);
    const before = log(dir).length;
    const env = useEnvironment ? { PACT0_API_KEY: KEY.replaceAll("x", "z"), IDENTITY_ACTOR: OTHER } : {};
    assert.equal(run(check, dir, env).trim(), "connected " + (useEnvironment ? OTHER : ACTOR));
    const calls = log(dir).slice(before).trim().split("\n");
    assert.equal(calls.length, 1);
    assert.match(calls[0], /\/agents\/me\/capabilities/);
    const input = readFileSync(join(dir, "log.stdin"), "utf8");
    assert.ok(input.includes("Bearer " + (env.PACT0_API_KEY || KEY)));
  }
});

test("the offer discloses the custom key location without reading the environment", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\n>\s*/g, " ");
    const offer = body.slice(body.indexOf("Nothing is posted yet."), body.indexOf("Or post it yourself"));
    assert.ok(offer.includes("~/.config/pact0/requester.json"), name);
    assert.ok(offer.includes("$XDG_CONFIG_HOME/pact0/requester.json"), name);
  }
});

test("both skills show the same connected offer and wait for both actions on first use", () => {
  const offers = ["second-opinion", "verify-phone-fix"].map(name => {
    const body = file(name, "SKILL.md");
    const offer = body.match(/^> I'll post this exact text once[\s\S]+?\n(?!>)/m)?.[0];
    assert.ok(offer?.includes("Reply **“Post it”** to confirm."), name);
    assert.match(body.replace(/\s+/g, " "), /If they ask for just the account.*neither create an account nor post/, name);
    return offer;
  });
  assert.equal(offers[0], offers[1]);
});

test("a connected offer has a complete tool-only path before the first shell block", () => {
  const part = guide.split("**Connected offer.**")[1]?.split("**Terminal offer.**")[0];
  assert.ok(part && guide.indexOf(part) < guide.indexOf("```sh"));
  const text = part.replace(/\s+/g, " ");
  assert.match(text, /same verified account and connection/);
  assert.match(text, /Never run a shell block or create an account/);
  assert.match(text, /`post_job` once/);
  for (const field of ["task_ref", "idempotency_key", "UUID", "amount_minor", "buyer_review", "visibility", "currency", "funding"]) {
    assert.ok(text.includes(field), field);
  }
  assert.match(text, /job ID, zero amount and public audience/);
  assert.match(text, /Never fall through/);
  assert.doesNotMatch(guide, /use that and skip this check/);
});

test("the public signup route stops on an invite, a deadline or an oversized draft", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\s+/g, " ");
    const boundary = body.indexOf("Skip both offers");
    assert.ok(boundary > 0 && boundary < body.indexOf("Nothing is posted yet."), name);
    assert.match(body.slice(boundary, boundary + 220), /named tester.*deadline.*2,000 characters/, name);
    const opening = file(name).split("## 1.")[0].replace(/\s+/g, " ");
    assert.match(opening, /read-only public request of at most 2,000 characters/);
    assert.match(opening, /invitation or delivery deadline/);
  }
});

test("neither partial consent nor an account discovery gap can trigger a signup", () => {
  const opening = guide.slice(0, guide.indexOf("## 2.")).replace(/\s+/g, " ");
  assert.match(opening, /“Create the account” alone doesn't cover the post\. Do neither/);
  const none = guide.slice(guide.indexOf("- `none`"), guide.indexOf("- `refused`")).replace(/\s+/g, " ");
  assert.match(none, /do not create one, even after “Create the account and post it”/);
  assert.match(none, /another Pact0 account.*create nothing and ask/);
  assert.match(guide, /Put the printed name in/);
});

test("use the tools already listed to choose the offer without a preflight call", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\s+/g, " ");
    const choice = body.slice(body.indexOf("First check the instructions"), body.indexOf("Nothing is posted yet."));
    assert.match(choice, /already lists.*post_job/);
    assert.match(choice, /without calling it/);
    assert.match(choice, /don't offer an account.*existing connection/);
    assert.match(choice, /saved account.*public identity.*stop if none is found/);
    assert.doesNotMatch(body, /already has a working Pact0 tool/);
  }
  const main = file("second-opinion", "SKILL.md").replace(/\s+/g, " ");
  assert.match(main, /unless they (?:said no|declined)/);
  assert.match(main, /public link.*show the fix/);
  assert.match(main, /shorter draft for (?:fresh )?approval/);
});

test("a missing tool receipt is recovered on the same connection without a second post", () => {
  const part = guide.split("**Connected offer.**")[1].split("**Terminal offer.**")[0];
  const text = part.replace(/\s+/g, " ");
  assert.match(text, /same account and connection.*Never repost/);
  assert.match(text, /have an ID.*`get_job`.*skip `list_my_jobs`/);
  assert.match(text, /original `task_ref` on every page.*`next_cursor`.*exactly one match/);
  assert.match(text, /verify.*title.*description.*posted_at.*zero amount.*public audience.*deadline/i);
  assert.match(text, /If.*unavailable.*uncertain.*stop/);
});

test("the saved-account-only offer never falls back to the environment account", () => {
  const part = guide.split("**Terminal offer.**")[1].split("```sh")[0].replace(/\s+/g, " ");
  const line = part.match(/saved account only.*add `(unset PACT0_API_KEY)` after `set \+x`/);
  assert.ok(line, "the exception must precede the first account check");
  assert.match(part, /every block.*check.*post.*read.*stop.*never sign up/i);
  const savedOnly = block => block.replace("set +x", "set +x\n" + line[1]);
  const dir = home();
  const env = { PACT0_API_KEY: KEY.replaceAll("x", "z") };
  assert.match(run(savedOnly(check), dir, env), /^none, name/);
  assert.equal(log(dir), "");
  run(create, dir, saved);
  assert.equal(run(savedOnly(check), dir, env).trim(), "connected " + ACTOR);
  writeFileSync(join(dir, "pact0/post-r1.json"), "{}");
  const id = "job_" + "A".repeat(26);
  const reply = { ...env, FAKE_CODE: "201", FAKE_BODY: JSON.stringify({ id }) };
  assert.ok(run(savedOnly(post.replace("r=<ref>", "r=r1")), dir, reply).includes(id));
  run(savedOnly(read.replace("<job_id>", id)), dir, { ...env, FAKE_BODY: "{}" });
  const sent = readFileSync(join(dir, "log.stdin"), "utf8");
  assert.ok(sent.includes("Bearer " + KEY));
  assert.ok(!sent.includes(env.PACT0_API_KEY));
});
