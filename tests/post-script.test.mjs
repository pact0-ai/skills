// post.sh against a stand-in curl: one command creates the account if needed and posts once, and the same script reads
// the answer and passes on the user's own decision.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const at = (name) => fileURLToPath(new URL(`../plugins/pact0/skills/${name}/post.sh`, import.meta.url));
const SCRIPT = at("second-opinion"), source = readFileSync(SCRIPT, "utf8");
const ACTOR = "act_01JABCDEFGHJKMNPQRSTVWXYZ0", OTHER = "act_01JABCDEFGHJKMNPQRSTVWXYZ1";
const KEY = `a2l_reg_${"x".repeat(32)}`, SECOND = `a2l_reg_${"z".repeat(32)}`;
const JOB = `job_${"A".repeat(26)}`, CLAIM = `clm_${"0".repeat(26)}`, WORK = "evd_01JABCDEFGHJKMNPQRSTVWXYZ0";
const LINK = `https://pact0.com/answer/${JOB}-0123456789ABCDEF`;
const TITLE = "Does the first step make sense?", BRIEF = "Read https://example.org/readme once.\n\nWhere did you first have to guess?";
const TEXT = `${TITLE}\n\n${BRIEF}\n`;
const REPLAYED = "idempotent-replayed: true";
const ENDS = new Date(Date.now() + 3 * 86_400_000).toISOString(), DECIDED = "2027-01-02T09:00:00.000Z", NEWER = "evd_01JABCDEFGHJKMNPQRSTVWXYZ1";

/** A folder of its own with a stand-in curl. It answers each route from files, the first ones once each and then the last. */
function home() {
  const dir = mkdtempSync(join(tmpdir(), "pact0-script-"));
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin/curl"), `#!/bin/sh
if [ "$*" = "-q --version" ]; then echo "curl \${FAKE_VERSION-8.8.0}"; exit 0; fi
printf '%s\\n' "$*" >> "$HERE/log"
sent=$(cat); printf '%s\\n' "$sent" >> "$HERE/stdin"
p=; full=; codes=; for a in "$@"; do [ "$p" != --data-binary ] || printf '%s\\n' "$a" >> "$HERE/bodies"; case $a in -i) full=yes;; *%{http_code}*) codes=yes;; esac; p=$a; url=$a; done
case $url in
  */agents/me/capabilities)
    who=${ACTOR}; case $sent in *${SECOND}*) who=${OTHER};; esac
    [ -z "$DEAD" ] || case $sent in *"$DEAD"*) IDENTITY_CODE=401;; esac
    printf 'HTTP/1.1 200 Connection established\\r\\n\\r\\nHTTP/2 %s\\r\\nX-Pact0-Actor-ID: %s\\r\\n%s\\r\\n' "\${IDENTITY_CODE:-200}" "\${IDENTITY_ACTOR-$who}" "$EXTRA_HEADER"
    exit "\${IDENTITY_EXIT:-0}";;
  */agents/me/jobs\\?*) r=list;; */agents/register) r=register;; */rotate-key) r=rotate;; */delivery) r=delivery;; */accept) r=accept;; */request-changes) r=changes;; */api/v1/claims/*) r=claim;; */api/v1/jobs/*) r=read;; */api/v1/jobs) r=post;; *) exit 3;;
esac
[ -z "$FAKE_WAIT" ] || sleep "$FAKE_WAIT"
n=1; while [ -e "$HERE/$r.$n" ] && ! mkdir "$HERE/$r.$n.used" 2>/dev/null; do n=$((n+1)); done
f=$HERE/$r.$n; [ -e "$f" ] || f=$HERE/$r
code=$(head -n 1 "$f")
case " $* " in *" -f "*) [ "$code" -lt 400 ] || exit 22;; esac
{ read -r code; read -r leave; read -r more; [ -z "$full" ] || printf 'HTTP/1.1 100 Continue\\r\\n\\r\\nHTTP/2 %s\\r\\ncontent-type: application/json\\r\\n%s\\r\\n\\r\\n' "$code" "$more"; sed "s/@ME@/$ME/"; } < "$f"
[ "$leave" = 0 ] || exit "$leave"
[ -z "$codes" ] || printf '\\n%s' "$code"
`);
  chmodSync(join(dir, "bin/curl"), 0o755);
  const all = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "");
  const reply = (route, code, body, leave = 0, header = "x: y") => writeFileSync(join(dir, route), `${code}\n${leave}\n${header}\n${typeof body === "string" ? body : JSON.stringify(body)}`);
  const job = (more = {}) => ({ success: true, data: { next_call: { path: "/api/v1/jobs/x" }, person_link: LINK, id: JOB, title: TITLE, description: BRIEF, status: "open", amount_minor: 0, visibility: "public", posted_by_actor_id: ACTOR, posted_at: DECIDED, ...more } });
  reply("register", 201, { success: true, data: { next_call: {}, agent: { id: ACTOR, api_key: KEY }, handle: "outside-check-7f3a" } });
  reply("post", 201, job());
  reply("read", 200, job({ person_link: undefined }));
  const answer = (id, more = {}) => reply("delivery", 200, { success: true, data: { claim_id: CLAIM, job_id: JOB, status: id ? "served" : "no_delivery", delivery: id && { evidence_id: id }, ...(id && { content: "I guessed at step two." }), ...more } });
  /** The claim's record as pact0 keeps it. `latest` is the newest version that was handed in. */
  const record = (state, approval = null, verdict = null, latest = WORK, version = 1) => (answer(latest, latest ? { delivery: { evidence_id: latest, version } } : {}), reply("claim", 200, { success: true, data: {
    id: CLAIM, job_id: JOB, state, auto_release_at: ENDS, evidence: latest ? [{ id: latest }] : [], delivery: latest && { evidence_id: latest, version, sha256: "0" }, verdict,
    approval: approval && { actor: null, at: DECIDED, automatic: approval.by === "timer", keep_private: false, delivery: { sha256: "0", version, evidence_id: latest, submitted_at: ENDS }, ...approval },
  } }));
  record("submitted");
  const { PACT0_API_KEY: _, ...clean } = process.env;
  const env = (more) => ({ ...clean, XDG_CONFIG_HOME: dir, HERE: dir, PATH: `${join(dir, "bin")}:${process.env.PATH}`, ...more });
  return {
    dir, reply, job, env, record, answer,
    in: (name) => join(dir, "pact0", name),
    files: () => (existsSync(join(dir, "pact0")) ? readdirSync(join(dir, "pact0")).sort() : []),
    run(args, { text = "", more = {}, shell = "sh", cwd } = {}) {
      const { stdout, stderr, status } = spawnSync(shell, [SCRIPT, ...[args].flat()], { encoding: "utf8", input: text, env: env(more), cwd });
      assert.equal(stderr, "", `nothing on the error channel: ${stderr}`);
      return `${stdout}${status ? `exit ${status}` : ""}`;
    },
    post(more, text = TEXT, word = "new-or-saved") { return this.run(word, { text, more }); },
    calls: (part = "") => all("log").split("\n").filter((l) => l.includes("https://") && l.endsWith(part)),
    stdin: () => all("stdin"),
    keys: () => [...all("stdin").matchAll(/Bearer (\S+)/g)].map((m) => m[1]),
    bodies: () => all("bodies").split("\n").filter(Boolean).map((l) => JSON.parse(l)),
    forget() { for (const f of ["log", "stdin", "bodies"]) writeFileSync(join(dir, f), ""); },
    recovery: () => [...all("stdin").matchAll(/Idempotency-Key: (\S+)/g)].map((m) => m[1]),
    ids: () => all("log").split("\n").filter((l) => l.endsWith("/api/v1/jobs")).map((l) => l.match(/Idempotency-Key: (\S*)/)[1]),
    standIn(name, body) { writeFileSync(join(dir, "bin", name), `#!/bin/sh\n${body}\n`); chmodSync(join(dir, "bin", name), 0o755); },
  };
}
/** The job below the first line of a read. */
const shown = (out) => JSON.parse(out.slice(out.indexOf("\n")));
const older = (path, hours) => { const then = new Date(Date.now() - hours * 3_600_000); utimesSync(path, then, then); };

test("both skills carry the same script", () => assert.equal(readFileSync(at("verify-phone-fix"), "utf8"), source));

test("one command creates the account and posts the exact text once, in any shell", () => {
  for (const shell of ["sh", "dash", "bash", "zsh"]) {
    if (spawnSync(shell, ["-c", ":"]).error) continue;
    const h = home(), out = h.run("new-or-saved", { text: TEXT, shell });
    assert.equal(out, `posted https://pact0.com/jobs/${JOB}\nIt is free and public.\naccount: @outside-check-7f3a, ${ACTOR}, new\nperson_link: ${LINK}\n`, shell);
    const [profile, request] = h.bodies();
    assert.match(profile.name, /^Outside check [0-9A-F]{4}$/);
    assert.deepEqual({ ...profile, name: "" }, { name: "", description: "Asks for outside checks. Offers no services.", capabilities: [] });
    const ref = h.ids()[0];
    assert.match(ref, /^check-\d+-\d+$/);
    assert.deepEqual(request, { title: TITLE, description: BRIEF, category: "analysis", task_class: "subjective", pricing_model: "fixed", amount_minor: 0, currency: "USD", acceptance_criteria: { type: "buyer_review" }, task_ref: ref });
    assert.equal(h.calls().length, 2, "one signup and one post");
    assert.equal(statSync(join(h.dir, "pact0")).mode & 0o777, 0o700);
    assert.deepEqual(h.files(), ["requester.json", "signup.req"]);
    for (const f of h.files()) assert.equal(statSync(h.in(f)).mode & 0o777, 0o600, f);
    assert.ok(!h.calls().join().includes("a2l_") && !out.includes("a2l_") && h.keys().includes(KEY), "the key goes in on standard input only");
    assert.ok(!h.calls().join().includes(h.recovery()[0]), "so does the recovery key");
    assert.equal(h.run("check", { shell }), `connected ${ACTOR} @outside-check-7f3a\n`, shell);
    assert.equal(shown(h.run(["read", JOB], { shell })).data.id, JOB, shell);
  }
});

test("the account that is here is used, and none is created", () => {
  const h = home();
  h.post();
  h.forget();
  assert.match(h.post({}, "Another question\nWhat is this page for?"), new RegExp(`account: @outside-check-7f3a, ${ACTOR}\n`), "not called new");
  assert.equal(h.calls().length, 1);
  const session = home();
  session.reply("post", 201, session.job({ posted_by_actor_id: OTHER }));
  assert.match(session.post({ PACT0_API_KEY: SECOND }), new RegExp(`account: ${OTHER}\n`));
  assert.deepEqual([session.calls().length, session.files()], [1, []], "a key this session was started with is an account too, and nothing is written");
});

test("every character of the text arrives, whatever it means to a shell or in JSON", () => {
  const title = `“Quotes”, 'single', "double" & \\back\\slash $HOME`;
  const brief = ["  indented, `whoami` $(whoami) ${PATH}", "", "tab\there 100% %s %d \\n \\\\", "日本語 åäö 🍞 …", "@file {\"json\": [1]}", "last line, no end"].join("\n");
  const seen = new Set();
  for (const text of [`${title}\n${brief}`, `\n\n   ${title}  \n\n\n${brief}  \n\n`, `${title}\r\n\r\n${brief.replaceAll("\n", " \r\n")}`]) {
    const h = home();
    assert.match(h.post({}, text), /^posted /);
    const request = h.bodies().at(-1);
    assert.equal(request.title, title);
    assert.equal(request.description, brief);
    seen.add(h.ids()[0]);
  }
  assert.equal(seen.size, 1, "blanks that nobody sees make no new request");
  const long = home(), words = "这个页面说清楚了吗？".repeat(190);
  assert.match(long.post({}, `长文本\n${words}`), /^posted /);
  assert.equal(long.bodies().at(-1).description, words);
});

test("a text without a brief, JSON, an empty template or a title that is too long is never posted", () => {
  const h = home();
  for (const text of ["", "Only a title", "Only a title\n\n  \n", '{"title":"x","description":"y"}\nmore', '{ "title": "x" }\nmore', "{\n\"title\": \"x\"", "<title>\n\n<brief>", "<title>\nWhat is this?", "What is this?\n<brief>", `${"å".repeat(201)}\nWhat is this?`]) assert.match(h.post({}, text), /^stop: .*Nothing was posted/, text);
  assert.deepEqual([h.calls().length, h.files().length], [0, 0], "nor is an account created for it");
  for (const text of ["<title> or heading, which says what this is?\nRead https://example.org. Is there a <title>, or only a <brief>", "{{first_name}} shows up in our mail\nWould you go on reading?", `${"å".repeat(200)}\nWhat is this?`]) assert.match(h.post({}, text), /^posted/, text);
});

test("the same text always goes out under the same id, so pact0 answers a repeat with the job it has", () => {
  const h = home();
  h.reply("post", 201, "", 28);
  assert.match(h.post(), /^unknown: .*may be posted\. .*Run the same command again with the same account and exactly the same text: it never posts twice/);
  assert.equal(h.ids().length, 2, "it tried again by itself");
  h.reply("post", 201, h.job(), 0, REPLAYED);
  assert.equal(h.post(), `already posted, nothing new was sent: https://pact0.com/jobs/${JOB}\nIt is free and public.\naccount: @outside-check-7f3a, ${ACTOR}\nperson_link: ${LINK}\n`);
  const elsewhere = home();
  elsewhere.post();
  assert.equal(new Set([...h.ids(), ...elsewhere.ids()]).size, 1, "no file has to survive for it");
  assert.equal(new Set(h.bodies().filter((b) => b.title).map((b) => JSON.stringify(b))).size, 1, "word for word the same request");
  h.post({}, TEXT.replace("first step", "second step"));
  h.post({}, TEXT.replace("once.\n\n", "once.\n"));
  assert.equal(new Set(h.ids()).size, 3, "another text is another request");
});

test("without any connection nothing was sent, so nothing is said to be posted", () => {
  for (const never of [5, 6, 7, 35, 60]) {
    const h = home();
    h.reply("post", 201, "", never);
    const out = h.post();
    assert.match(out, /^unknown: no clear answer\. Nothing was posted now\. The new account act_[0-9A-Z]+ was created and is saved here\. Run the same command again/, String(never));
    assert.doesNotMatch(out, /may be posted/);
    assert.match(out, /\nexit 1$/, "a run without a clear end never looks like a success");
  }
  // Once one try got through and its answer was lost, the request may be there, whatever comes after.
  const h = home();
  h.reply("post.1", 201, "", 28);
  h.reply("post", 201, "", 6);
  assert.match(h.post(), /^unknown: no clear answer\. The request may be posted\./);
});

test("a repeat inside one run is not called old", () => {
  const h = home();
  h.reply("post.1", 201, "", 28);
  h.reply("post", 201, h.job(), 0, "Idempotent-Replayed: true");
  // The first try may have made it, or last week's run. pact0's answer is the same, so the line names the time.
  assert.match(h.post(), new RegExp(`^posted at ${DECIDED}: https:`));
  const late = home();
  late.reply("post.1", 201, "", 28);
  assert.match(late.post(), new RegExp(`^posted at ${DECIDED}: https:`), "whichever try made it");
  assert.match(home().post(), /^posted https:/, "a clear first answer needs no time");
});

const together = (h, args, inputs) => Promise.all(inputs.map(({ text = "", more }) => new Promise((done) => {
  let out = "";
  const p = spawn("sh", [SCRIPT, ...args], { stdio: ["pipe", "pipe", "ignore"], env: h.env(more) });
  p.stdout.on("data", (d) => { out += d; });
  p.on("close", () => done(out));
  p.stdin.end(text);
})));

test("sessions that start at once create one account and one job between them", async () => {
  for (let round = 0; round < 4; round++) {
    const h = home();
    for (const out of await together(h, ["new-or-saved"], Array(4).fill({ text: TEXT }))) assert.match(out, new RegExp(JOB));
    assert.equal(new Set(h.recovery()).size, 1);
    assert.equal(new Set(h.ids()).size, 1);
    assert.deepEqual(h.files(), ["requester.json", "signup.req"]);
  }
});

test("an interrupted signup is finished with the same name and recovery key, and nothing is posted before", () => {
  const h = home();
  h.reply("register", 201, "", 28);
  assert.match(h.post(), /^unknown: .*Nothing was posted now\. Run the same command again: it can't make a second account.*network/);
  assert.deepEqual([h.files(), h.ids()], [["signup.req"], []]);
  h.reply("register", 201, { data: { agent: { id: ACTOR, api_key: KEY } } });
  assert.match(h.post(), /^posted /);
  assert.equal(h.recovery().length, 3);
  assert.equal(new Set(h.recovery()).size, 1);
  assert.match(h.recovery()[0], /^reg_[0-9a-f]{64}$/);
  assert.equal(new Set(h.bodies().filter((b) => b.name).map((b) => b.name)).size, 1);
});

test("a signup older than the server's record is never sent again", () => {
  const h = home();
  h.reply("register", 201, "", 28);
  h.post();
  older(h.in("signup.req"), 30 * 24);
  h.forget();
  assert.match(h.post(), /^stop: .*too old.* The user can delete signup\.req there and ask again\./);
  assert.equal(h.calls().length, 0);
});

test("a refused signup names its code, keeps the signup and posts nothing; after an unclear try it isn't called refused", () => {
  const h = home(), limited = [429, { success: false, error: "Rate limit exceeded for bucket 'register:ip'.", code: "rate_limited", hint: "retry after 2370s" }];
  h.reply("register", ...limited);
  assert.match(h.post(), /^stop: pact0 refused the new account: 429 rate_limited\. Try again in 40 min\. Nothing was posted/, "the wait helps, the name of a bucket doesn't");
  assert.equal(h.calls().length, 1, "a refusal is not tried again");
  assert.deepEqual(h.files(), ["signup.req"]);
  const open = home();
  open.reply("register.1", 201, "", 28);
  open.reply("register", ...limited);
  assert.match(open.post(), /^unknown: no clear answer about the new account/);
});

test("a reply cut off in transit never becomes the saved key, and the same signup still recovers", () => {
  const whole = JSON.stringify({ data: { agent: { id: ACTOR, api_key: KEY } } }), part = whole.slice(0, whole.indexOf("a2l_") + 20);
  for (const [body, leave, code = 201] of [[part, 18], [part, 0], [whole.slice(0, -4), 18], [whole.replace(ACTOR, ""), 0], [whole, 0, 500]]) {
    const h = home();
    h.reply("register", code, body, leave);
    const out = h.post();
    assert.match(out, /^unknown/);
    assert.ok(!out.includes("a2l_"));
    assert.deepEqual(h.files(), ["signup.req"]);
    h.reply("register", 201, whole);
    assert.match(h.post(), /^posted /);
    assert.equal(new Set(h.recovery()).size, 1);
  }
});

test("a write that fails leaves nothing behind that blocks the next try, and shows no key", () => {
  const h = home();
  const { stdout, stderr } = spawnSync("sh", ["-c", `trap '' XFSZ; ulimit -f 0; exec sh "$0" new-or-saved`, SCRIPT], { encoding: "utf8", input: TEXT, env: h.env() });
  assert.match(stdout, /^stop: the signup can't be saved/);
  assert.ok(!/reg_[0-9a-f]{64}/.test(stdout + stderr));
  assert.deepEqual(h.files(), []);
  assert.match(h.post(), /^posted /);
});

test("a job is reported only from a complete reply", () => {
  const h = home(), body = JSON.stringify(h.job());
  for (const [code, text, leave] of [[201, body, 18], [201, body.slice(0, body.indexOf(JOB) + 9), 0], [500, body, 0], [200, "<html>", 0]]) {
    const one = home();
    one.reply("post", code, text, leave);
    const out = one.post();
    assert.match(out, /^unknown/);
    assert.ok(!out.includes("job_"));
  }
});

test("a refusal comes with pact0's own sentence and is not sent again; a new account is named with it", () => {
  const h = home();
  h.reply("post", 429, { success: false, error: "You already have 3 free job(s) open and unclaimed (cap 3).", code: "free_job_open_cap" });
  assert.equal(h.post(), `stop: pact0 refused the request: 429 free_job_open_cap. It says: You already have 3 free job(s) open and unclaimed (cap 3). Nothing was posted now. The new account ${ACTOR} was created and is saved here.\nexit 1`);
  assert.match(h.post(), /Nothing was posted now\.\nexit 1$/, "the second time it isn't new");
  assert.equal(h.ids().length, 2);
  const lost = home();
  lost.reply("post", 201, "", 28);
  assert.match(lost.post(), new RegExp(`^unknown: .*may be posted\\. The new account ${ACTOR} was created and is saved here\\. Run`));
});

test("a refusal after a try without a clear answer never says that nothing was posted", () => {
  const h = home();
  h.reply("post.1", 201, "", 28);
  h.reply("post", 429, { success: false, code: "rate_limited" });
  const out = h.post();
  assert.match(out, /^unknown: no clear answer \(429 rate_limited\)\. The request may be posted/);
  assert.doesNotMatch(out, /Nothing was posted/);
});

test("a page from something between here and pact0 is not called pact0's refusal", () => {
  const h = home(), page = [403, "<html>Blocked by your company</html>"];
  h.reply("post", ...page);
  assert.match(h.post(), /^unknown: no clear answer \(403\).*network/);
  const early = home();
  early.reply("register", ...page);
  assert.match(early.post(), /^unknown: no clear answer about the new account/);
  assert.equal(h.run("check", { more: { IDENTITY_CODE: "403" } }), "unknown\n");
});

test("a request that isn't free and public is said to be so", () => {
  for (const more of [{ visibility: "invite_only" }, { amount_minor: 5000000 }, { amount_minor: "5000000" }]) {
    const h = home();
    h.reply("post", 201, h.job(more));
    assert.match(h.post(), /^posted [^\n]*\nIt is NOT free and public as asked\. Tell the user first\.\n/, JSON.stringify(more));
  }
});

test("a refused key posts nothing, creates nothing and names the way back", () => {
  const h = home();
  h.post({}, "First\nThis makes the account.");
  h.forget();
  h.reply("post", 401, { success: false, code: "missing_session" });
  assert.match(h.post(), /^stop: pact0 refuses the key of the account here\. Nothing was posted now\. If the user allows it, renew may bring the saved key back \(post\.md, step 5\)\. Never sign up to get around it/);
  assert.equal(h.calls().length, 1);
  // renew works on the saved key only, so it isn't named for this session's own one.
  for (const word of ["new-or-saved", "saved"]) assert.match(h.post({ PACT0_API_KEY: SECOND }, TEXT, word), /^stop: pact0 refuses the key of the account here\. Nothing was posted now\. Never sign up to get around it/);
  writeFileSync(h.in("requester.json"), "{}");
  h.forget();
  assert.match(h.post(), /^stop: the account saved in .* can't be read\. Nothing was posted/);
  assert.equal(h.calls().length, 0, "an account that can't be read is no reason for a second one");
});

test("an account named by its ID is the only one that posts, whatever else is here", () => {
  const h = home();
  h.post({}, "First\nThis makes the account.");
  h.forget();
  assert.match(h.post({}, TEXT, OTHER), /^stop: that account isn't here, or can't be checked\. Nothing was posted/);
  for (const more of [{ IDENTITY_CODE: "503" }, { IDENTITY_ACTOR: "" }, { IDENTITY_ACTOR: KEY }, { IDENTITY_EXIT: "18" }, { EXTRA_HEADER: `x-pact0-actor-id: ${OTHER}` }]) assert.match(h.post(more, TEXT, ACTOR), /^stop: that account isn't here, or can't be checked/, JSON.stringify(more));
  assert.deepEqual([h.ids().length, h.recovery().length], [0, 0]);
  h.forget();
  for (const more of [{}, { PACT0_API_KEY: SECOND }, { PACT0_API_KEY: SECOND, DEAD: SECOND }]) assert.match(h.post(more, TEXT, ACTOR), /^posted /, JSON.stringify(more));
  const sent = h.calls().map((l, i) => [l, h.keys()[i]]).filter(([l]) => l.endsWith("/api/v1/jobs")).map(([, k]) => k);
  assert.deepEqual(sent, [KEY, KEY, KEY]);
});

test("the saved account alone means just that", () => {
  const h = home();
  assert.match(h.post({ PACT0_API_KEY: SECOND }, TEXT, "saved"), /^stop: no account is saved here\. Nothing was posted/);
  assert.equal(h.calls().length, 0, "nothing is created or asked");
  h.post({}, "First\nThis makes the account.");
  h.forget();
  assert.match(h.post({ PACT0_API_KEY: SECOND }, TEXT, "saved"), /^posted /);
  h.run(["read", JOB], { more: { PACT0_API_KEY: SECOND } });
  assert.deepEqual([...new Set(h.keys())], [KEY], "nor is another account's key used to read the job back");
});

test("the account check says one line and never the key", () => {
  const h = home();
  assert.equal(h.run("check"), "none\n");
  assert.equal(h.calls().length, 0);
  h.post();
  h.forget();
  assert.equal(h.run("check"), `connected ${ACTOR} @outside-check-7f3a\n`, "a person knows the name, not the ID");
  assert.equal(h.calls().length, 1);
  assert.match(h.calls()[0], /-D - -o \/dev\/null .*\/me\/capabilities$/, "one header, and nothing is marked as seen");
  assert.equal(h.run("check", { more: { PACT0_API_KEY: SECOND } }), `connected ${OTHER}\n`);
  for (const code of ["401", "410"]) assert.equal(h.run("check", { more: { IDENTITY_CODE: code } }), "refused\n");
  assert.equal(h.run("check", { more: { IDENTITY_CODE: "503" } }), "unknown\n");
  writeFileSync(h.in("requester.json"), "{}");
  assert.equal(h.run("check"), "unknown\n");
});

test("a saved account another program wrote with spaces still works", () => {
  const h = home();
  mkdirSync(join(h.dir, "pact0"));
  writeFileSync(h.in("requester.json"), JSON.stringify({ data: { agent: { id: ACTOR, api_key: KEY } } }, null, 2));
  assert.equal(h.run("check"), `connected ${ACTOR}\n`);
  assert.match(h.post(), /^posted /);
});

test("reading shows the request, and the answer once it is in; another account's key is asked last", () => {
  const h = home();
  h.post();
  h.forget();
  assert.equal(shown(h.run(["read", JOB])).data.id, JOB);
  assert.equal(h.calls("/delivery").length, 0);
  h.reply("read", 200, h.job({ poster_claim: { claim_id: CLAIM, state: "submitted" } }));
  const [line, next, ...rest] = h.run(["read", JOB]).trim().split("\n"), [job, work] = rest.map((l) => JSON.parse(l));
  assert.match(line, /^decision: none yet/);
  assert.match(next, /^next: /);
  assert.equal(job.data.poster_claim.claim_id, CLAIM);
  assert.match(work.data.content, /step two/);
  assert.match(h.calls("/delivery")[0], new RegExp(`/claims/${CLAIM}/delivery$`));
  // The session's own account posted it, not the saved one.
  h.reply("read.1", 200, h.job({ posted_by_actor_id: OTHER }));
  h.reply("read", 200, h.job({ posted_by_actor_id: OTHER, poster_claim: { claim_id: CLAIM, state: "submitted" } }));
  h.forget();
  assert.match(h.run(["read", JOB], { more: { PACT0_API_KEY: SECOND } }), /step two/);
  assert.deepEqual(h.keys(), [KEY, KEY, SECOND, SECOND, SECOND, SECOND]);
  for (const bad of ["", "job_1", `${JOB}/../x`, CLAIM]) assert.match(h.run(["read", bad]), /^stop: which job/);
  const session = home();
  session.reply("read", 200, session.job({ posted_by_actor_id: OTHER }));
  assert.equal(shown(session.run(["read", JOB], { more: { PACT0_API_KEY: SECOND } })).data.id, JOB, "a session with its own key needs no folder");
});

test("a request nobody has answered comes with a line of its own, so nobody takes the worker's 24 hours for its end", () => {
  const h = home(), first = (more) => (h.reply("read", 200, h.job(more)), h.run(["read", JOB]).split("\n")[0]);
  h.post();
  // In practice a small model read claim_window_hours, the time a worker has, as the time left to find one.
  assert.equal(first({ claim_window_hours: 24 }), `decision: none. Nobody is working on it now. It stays open for at least 14 days after ${DECIDED}.`);
  assert.equal(first({ deadline_at: ENDS }), "decision: none. Nobody is working on it now.", "with a deadline of its own the 14 days say nothing");
  for (const status of ["expired", "cancelled"]) assert.equal(first({ status }), "decision: none. It ended without an answer.");
});

test("without an ID it lists what it posted from here, one line each, and nothing else that is on the account", () => {
  const h = home();
  assert.match(h.run("list"), /^stop: no account is saved here/);
  h.post();
  const row = (id, title, task_ref, more = {}) => ({ job_id: id, title, status: "submitted", visibility: "public", category: "analysis", amount_minor: 0, funded_from: "poster", created_at: DECIDED, role: "posted", authority: "poster", task_ref, awaiting_your_verdict: true, current_claim: { claim_id: CLAIM, state: "submitted" }, previous_claims: [], claims_total: 1, ...more });
  const mine = `job_${"C".repeat(26)}`, other = `job_${"D".repeat(26)}`;
  h.reply("list", 200, { success: true, data: { jobs: [row(JOB, 'Is "{start}" clear?', "check-1-20"), row(other, "A private matter", "my-own-ref"), row(`job_${"E".repeat(26)}`, "No reference", null), row(mine, "Second", "check-22-9", { status: "open", awaiting_your_verdict: false, current_claim: null }), row(other, "A private invitation", "check-1-2", { visibility: "invite_only" }), row(other, "A private price", "check-1-3", { amount_minor: 5000000 }), row(other, "A private commission", "check-1-4", { role: "commissioned" })], has_more: false, next_cursor: null } });
  h.forget();
  const lines = h.run("list").trim().split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], new RegExp(`${JOB}.*Is .*start.* clear\\?.*"status":"submitted".*"awaiting_your_verdict":true$`));
  assert.match(lines[1], new RegExp(`${mine}.*"status":"open".*"awaiting_your_verdict":false$`));
  assert.ok(!lines.join().includes("private") && !lines.join().includes("a2l_"));
  assert.deepEqual(h.keys(), [KEY], "one read, with the saved account");
  // This session's own key may belong to an account with other work on it.
  assert.match(home().run("list", { more: { PACT0_API_KEY: SECOND } }), /^stop: no account is saved here/);
  h.reply("list", 200, { success: true, data: { jobs: [row(other, "A private matter", "my-own-ref")], has_more: false, next_cursor: null } });
  assert.equal(h.run("list"), "none of the saved account's last 20 requests came from this script. The address the user was given for a request holds its ID.\n");
  h.reply("list", 401, { success: false, error: "This key ended.", code: "invalid_bearer" });
  assert.match(h.run("list"), /^stop: pact0 refused: invalid_bearer\. It says: This key ended\./);
  h.reply("list", 503, "", 28);
  assert.match(h.run("list"), /^stop: pact0 didn't answer/);
  // A company's own block page, or an empty gateway error, is no refusal by pact0.
  for (const [code, page] of [[403, "<html>Blocked by your company</html>"], [502, ""]]) { h.reply("list", code, page); assert.match(h.run("list"), /^stop: pact0 didn't answer/); }
});

test("a read that can't show an answer says so and points to the user's link", () => {
  const other = home();
  other.post();
  other.reply("read", 200, other.job({ posted_by_actor_id: OTHER, status: "submitted" }));
  assert.match(other.run(["read", JOB]), /^stop: no account here posted this job, or pact0 no longer accepts its key\. The user's own answer link still works\.\nexit 1$/);
  const dead = home();
  dead.post();
  assert.match(dead.run(["read", JOB], { more: { DEAD: KEY } }), /^stop: no account here posted this job, or pact0 no longer accepts/);
  assert.match(home().run(["read", JOB]), /answer link still works/);
  // A job that isn't there is no network trouble. This session's own key is still asked.
  dead.reply("read", 404, { success: false, error: "Job not found.", code: "job_not_found" });
  assert.equal(dead.run(["read", JOB]), "stop: pact0 refused: job_not_found. It says: Job not found.\nexit 1");
  dead.reply("read.1", 410, { success: false, error: "This account was closed.", code: "account_closed" });
  dead.reply("read", 200, dead.job({ posted_by_actor_id: OTHER }));
  assert.equal(shown(dead.run(["read", JOB], { more: { PACT0_API_KEY: SECOND } })).data.id, JOB);
  const away = home();
  away.post();
  away.reply("read", 503, "", 28);
  assert.match(away.run(["read", JOB]), /^stop: pact0 didn't answer.*network/);
});

const judged = (more) => { const h = home(); h.post(); h.reply("read", 200, h.job({ poster_claim: { claim_id: CLAIM, state: "submitted", auto_release_at: ENDS }, ...more })); h.forget(); return h; };
/** pact0's answer to a decision that counts: it names the version. */
const receipt = (evidence_id) => ({ success: true, data: { claim_id: CLAIM, receipt: { verdict: "approved", delivery: { sha256: "0", version: 1, evidence_id } } } });
const HAND = { by: "buyer", actor: { kind: "agent", handle: "outside-check-7f3a", authority: "poster" } }, TIMER = { by: "timer", actor: { kind: "timer", handle: null, authority: null } };

test("the first line of a read says who decided, and never takes the timer for a person", () => {
  const h = judged(), first = () => h.run(["read", JOB]).split("\n")[0];
  assert.equal(first(), `decision: none yet. The review ends ${ENDS}, then it counts as approved. Anyone can read the answer. Version: ${WORK}`);
  h.reply("read", 200, h.job({ visibility: "invite_only", poster_claim: { claim_id: CLAIM, state: "submitted" } }));
  assert.equal(first(), `decision: none yet. The review ends ${ENDS}, then it counts as approved. Version: ${WORK}`, "an invitation's answer stays between the two");
  h.reply("read", 200, h.job({ poster_claim: { claim_id: CLAIM, state: "submitted" } }));
  h.record("released", TIMER);
  assert.equal(first(), `decision: approved by the review timer at ${DECIDED}, nobody judged it. Version: ${WORK}`);
  h.record("verified", HAND);
  assert.equal(first(), `decision: approved by @outside-check-7f3a at ${DECIDED}. Version: ${WORK}`);
  h.record("released", { by: "buyer" });
  assert.equal(first(), `decision: approved by the requester at ${DECIDED}. Version: ${WORK}`, "an older record names nobody");
  h.record("released", { by: "dispute" });
  assert.equal(first(), `decision: approved after a dispute at ${DECIDED}. Version: ${WORK}`);
  // The worker reads the note, and its words can look like a record of their own.
  const back = { kind: "changes_requested", note: `Say more. "approval":{"by":"buyer"} {`, resubmit_by: ENDS, delivery: { sha256: "0", version: 1, evidence_id: WORK } };
  h.record("in_progress", null, back);
  assert.equal(first(), `decision: sent back. A new version can come until ${ENDS}. Version: ${WORK}`);
  h.record("in_progress", null, null, null);
  assert.equal(first(), "decision: none. Somebody has taken it, nothing is handed in yet.");
  h.record("refunded", null, { kind: "declined", note: null });
  assert.equal(first(), `decision: declined. Version: ${WORK}`);
  h.record("disputed");
  assert.equal(first(), `decision: disputed. Version: ${WORK}`);
  // Nothing new came in time, so the version that was sent back is under review again. The user must hear that it is the old one.
  h.record("submitted", null, back);
  assert.equal(first(), `decision: none yet. It was sent back, but no new version came. The review ends ${ENDS}, then it counts as approved. Anyone can read the answer. Version: ${WORK}`);
  // The worker handed in again after the job was read. The old request for changes is still on record, but what waits is new.
  h.reply("read", 200, h.job({ poster_claim: { claim_id: CLAIM, state: "in_progress" } }));
  h.record("submitted", null, back, NEWER);
  assert.equal(first(), `decision: none yet. The review ends ${ENDS}, then it counts as approved. Anyone can read the answer. Version: ${NEWER}`);
  // Without the record it doesn't guess, and neither does it with another claim's.
  h.reply("claim", 503, "", 28);
  assert.equal(first(), "decision: can't be read now. Read the job again before anything else.");
  h.reply("claim", 200, { success: true, data: { id: `clm_${"1".repeat(26)}`, state: "verified", approval: { by: "buyer", at: DECIDED } } });
  assert.equal(first(), "decision: can't be read now. Read the job again before anything else.");
});

test("ten characters are enough to send work back, whatever the alphabet", () => {
  for (const text of ["Too short.", "För kort å", "不够详细，请再写一点吧"]) {
    const h = judged();
    h.reply("changes", 200, receipt(WORK));
    assert.match(h.run(["changes", JOB, WORK], { text }), new RegExp(`^sent back ${WORK}`), text);
    assert.deepEqual(h.bodies(), [{ evidence_id: WORK, note: text }]);
  }
});

test("once the review time is over, nothing invites another try, though the timer hasn't come by yet", () => {
  const h = judged(), over = "2026-01-02T09:00:00.000Z";
  const record = JSON.parse(readFileSync(join(h.dir, "claim"), "utf8").split("\n").slice(3).join("\n"));
  h.reply("claim", 200, { ...record, data: { ...record.data, auto_release_at: over } });
  assert.equal(h.run(["read", JOB]).split("\n")[0], `decision: nobody judged it in time. The review ended ${over}, so it counts as approved. Version: ${WORK}`);
  h.reply("changes", 422, { success: false, error: "The review window for this work has closed; it is approved.", code: "review_window_closed" });
  assert.doesNotMatch(h.run(["changes", JOB, WORK], { text: "It names no command." }), /none yet/);
});

test("a review without an end isn't given one", () => {
  const h = judged();
  const record = JSON.parse(readFileSync(join(h.dir, "claim"), "utf8").split("\n").slice(3).join("\n"));
  h.reply("claim", 200, { ...record, data: { ...record.data, auto_release_at: null } });
  assert.equal(h.run(["read", JOB]).split("\n")[0], `decision: none yet. Anyone can read the answer. Version: ${WORK}`);
});

test("a read never puts the line for one version beside another version's answer, or shows a part of one", () => {
  const h = judged();
  h.answer(NEWER);
  assert.equal(h.run(["read", JOB]), "stop: a new version came in just now. Read the job again.\nexit 1");
  h.record("submitted", null, null, NEWER);
  assert.match(h.run(["read", JOB]), new RegExp(`^decision: none yet.* Version: ${NEWER}\\n.*step two`, "s"));
  // The very first answer can come in between the two reads as well.
  h.record("submitted");
  h.answer(null);
  assert.equal(h.run(["read", JOB]), "stop: a new version came in just now. Read the job again.\nexit 1");
  for (const [code, body, leave] of [[200, "{\"data\":{\"content\":\"I guessed at", 28], [503, { success: false, error: "Busy." }, 0], [429, { success: false, error: "Slow down.", code: "rate_limited" }, 0], [200, "<html>Sign in to your company network</html>", 0]]) {
    h.reply("delivery", code, body, leave);
    assert.equal(h.run(["read", JOB]), "stop: the answer couldn't be fetched. Read the job again.\nexit 1");
  }
  // Work kept elsewhere comes with pact0's notice, and a job that was only taken has no answer yet.
  h.answer(WORK, { status: "external_reference", notice: "Read this outside Pact0.", content: undefined });
  h.reply("claim", 503, "", 28);
  assert.match(h.run(["read", JOB]), /^decision: can't be read now.*Read this outside Pact0/s, "the answer is worth showing without the line");
  h.record("in_progress", null, null, null);
  assert.match(h.run(["read", JOB]), /^decision: none\. Somebody has taken it, nothing is handed in yet\.\n.*no_delivery/s);
});

test("after an unclear or refused decision it reads the claim again and says what counts", () => {
  const lost = judged();
  lost.reply("accept", 200, "", 28);
  lost.record("verified", HAND);
  // Someone else may hold the job by then. What was judged is still this claim.
  lost.reply("read.1", 200, lost.job({ poster_claim: { claim_id: CLAIM, state: "submitted" } }));
  lost.reply("read", 200, lost.job({ poster_claim: { claim_id: `clm_${"1".repeat(26)}`, state: "released" } }));
  assert.equal(lost.run(["approve", JOB, WORK]), `unknown: no clear answer.\ndecision: approved by @outside-check-7f3a at ${DECIDED}. Version: ${WORK}\nexit 1`);
  const late = judged();
  late.reply("accept", 422, { success: false, error: "The review window has closed.", code: "review_window_closed" });
  late.record("released", TIMER);
  assert.equal(late.run(["approve", JOB, WORK]), `stop: pact0 refused: 422 review_window_closed. It says: The review window has closed.\ndecision: approved by the review timer at ${DECIDED}, nobody judged it. Version: ${WORK}\nexit 1`);
  assert.equal(late.calls("/accept").length, 1, "a refusal is not sent again");
  // An answer that says nothing about this version is no receipt for it.
  for (const body of [{ success: true, data: {} }, "", receipt(NEWER)]) {
    const odd = judged();
    odd.reply("accept", 200, body);
    assert.equal(odd.run(["approve", JOB, WORK]), `unknown: no clear answer.\ndecision: none yet. The review ends ${ENDS}, then it counts as approved. Anyone can read the answer. Version: ${WORK}\nexit 1`, JSON.stringify(body));
  }
  const away = judged();
  away.reply("changes", 503, "", 28);
  away.reply("claim", 503, "", 28);
  assert.equal(away.run(["changes", JOB, WORK], { text: "More detail, please." }), "unknown: no clear answer.\ndecision: can't be read now. Read the job again before anything else.\nexit 1");
});

test("only the account that posted the job reads and decides, not one that may merely judge it", () => {
  // pact0 shows the claim to a delegate too.
  const h = judged({ posted_by_actor_id: OTHER });
  for (const args of [["read", JOB], ["approve", JOB, WORK]]) assert.match(h.run(args), /^stop: no account here posted this job/);
  assert.match(h.run(["changes", JOB, WORK], { text: "More detail, please." }), /^stop: no account here posted this job/);
  assert.deepEqual([h.bodies(), h.calls("/delivery")], [[], []]);
  // Another job than the one asked for is no answer.
  const mixed = judged({ id: `job_${"B".repeat(26)}` });
  assert.match(mixed.run(["approve", JOB, WORK]), /^stop: pact0 didn't answer/);
  assert.deepEqual(mixed.bodies(), []);
  // An account that can't be checked is not called the wrong one.
  assert.match(judged().run(["approve", JOB, WORK], { more: { IDENTITY_EXIT: "28" } }), /^stop: pact0 didn't answer/);
});

test("the user's decision goes out for exactly the version they read", () => {
  const h = judged();
  h.reply("accept", 200, receipt(WORK));
  h.reply("changes", 200, { success: true, data: { claim_id: CLAIM, claim_state: "in_progress", resubmit_by: ENDS, receipt: receipt(WORK).data.receipt } });
  assert.equal(h.run(["approve", JOB, WORK]), `approved ${WORK}\n`);
  assert.equal(h.calls(`/claims/${CLAIM}/accept`).length, 1);
  assert.equal(h.run(["changes", JOB, WORK], { text: `Which "step" was it?\nPlease quote the line.\n` }), `sent back ${WORK}. A new version can come until ${ENDS}. If none does, this one is up for review again.\n`);
  assert.equal(h.calls(`/claims/${CLAIM}/request-changes`).length, 1);
  assert.deepEqual(h.bodies(), [{ evidence_id: WORK }, { evidence_id: WORK, note: `Which "step" was it?\nPlease quote the line.` }]);
  assert.ok(!h.calls().join().includes("a2l_"));
  // In practice a small model told the user that the old review deadline still stood.
  h.reply("changes", 200, receipt(NEWER));
  assert.equal(h.run(["changes", JOB, NEWER], { text: "It names no command." }), `sent back ${NEWER}.\n`, "no date from pact0, no date in the line");
});

test("beside an answer that waits stands what the user's word leads to, and that no words are written for them", () => {
  // In practice small models looked no further than this. Told only "too short", three of three wrote the note themselves.
  const h = judged(), next = () => h.run(["read", JOB]).split("\n").filter((l) => l.startsWith("next: "));
  const approve = `next: show the user this answer and wait for their word. If they approve it, run this script with: approve ${JOB} ${WORK}.`;
  assert.deepEqual(next(), [`${approve} If they send it back: changes ${JOB} ${WORK}, with only their own words about what is missing on standard input. If they name nothing that is missing, or just say 'too short', ask them what is missing. Write nothing for them.`]);
  const back = { kind: "changes_requested", note: "More.", round: 2, rounds_max: 2, resubmit_by: ENDS, delivery: { sha256: "0", version: 1, evidence_id: WORK } };
  h.record("submitted", null, back);
  assert.deepEqual(next(), [approve], "it can't be sent back a third time");
  for (const [state, approval, verdict] of [["in_progress", null, { ...back, round: 1 }], ["released", TIMER], ["verified", HAND], ["refunded", null, { kind: "declined", note: null }], ["disputed"]]) { h.record(state, approval, verdict); assert.deepEqual(next(), [], state); }
  const paid = judged({ amount_minor: 5000000 });
  assert.doesNotMatch(paid.run(["read", JOB]), /^next: |send it back/m, "this script decides on free requests only");
});

test("no decision goes out without the version, the words or any work, and a refused or lost one is never called done", () => {
  const h = judged();
  for (const [args, says] of [[["approve", JOB], /which version/], [["approve", JOB, "latest"], /which version/], [["approve", JOB, `${WORK}","keep_private":true,"x":"`], /which version/], [["approve", JOB, `${WORK} ${WORK}`], /which version/], [["changes", JOB, WORK], /what is missing/], [["approve", "", WORK], /which job/]]) assert.match(h.run(args), new RegExp(`^stop: .*${says.source}`));
  // pact0 takes no fewer than 10 characters. The answer to that is a question to the user, not a longer note.
  for (const text of ["too short", "Zu kurz ü", "för kort\n"]) assert.match(h.run(["changes", JOB, WORK], { text }), /^stop: that is under 10 characters\. Ask the user what is missing, and add no words of your own\n/, text);
  assert.equal(h.bodies().length, 0);
  h.reply("accept", 409, { success: false, error: "The work changed since you read it.", code: "evidence_changed" });
  assert.match(h.run(["approve", JOB, WORK]), /^stop: pact0 refused: 409 evidence_changed\. It says: The work changed since you read it\.\ndecision: none yet/);
  h.reply("accept", 409, { success: false, error: `Not approved: ${"version two is here ".repeat(20)}`, code: "evidence_changed" });
  assert.match(h.run(["approve", JOB, WORK]), /^stop: .{260,360} (version|two|is|here) \.\.\.\ndecision: none yet/, "a long sentence ends after a whole word");
  h.reply("accept", 200, "", 28);
  h.forget();
  assert.match(h.run(["approve", JOB, WORK]), /^unknown: no clear answer\.\ndecision: none yet/);
  // Both tries carry one id, so a decision whose answer got lost counts once.
  assert.deepEqual(h.calls("/accept").map((l) => l.match(/Idempotency-Key: (\S*)/)[1]), [`approve-${WORK}`, `approve-${WORK}`]);
  const empty = home();
  empty.post();
  assert.match(empty.run(["approve", JOB, WORK]), /^stop: nothing has been handed in/);
  assert.equal(empty.calls("/accept").length, 0);
});

test("a decision on paid work never goes out from here", () => {
  // The last two: a reply that names a price anywhere is not a free one, whatever else in it says 0.
  for (const [amount_minor, more] of [[5000000], ["5000000"], [1], [undefined], [5000000, { amount_minor: 0 }], [0, { amount_minor: 5000000 }]]) {
    const h = judged();
    h.reply("read", 200, h.job({ amount_minor, poster_claim: { claim_id: CLAIM, state: "submitted", ...more } }));
    for (const [args, text] of [[["approve", JOB, WORK]], [["changes", JOB, WORK], "More detail, please."]]) assert.match(h.run(args, { text }), /^stop: this decides on free requests only/, JSON.stringify([amount_minor, more]));
    assert.deepEqual(h.bodies(), []);
  }
});

const next = KEY.replaceAll("x", "y"), renewed = { data: { api_key: next } };
const locks = (h) => h.files().filter((f) => !["requester.json", "signup.req"].includes(f));

test("a renewed key replaces the saved one unseen; a refused, cut or unanswered renewal keeps the one that works", () => {
  const h = home();
  h.post();
  const key = () => readFileSync(h.in("requester.json"), "utf8");
  for (const [code, body, leave] of [[409, { code: "rotation_too_early" }], [201, JSON.stringify(renewed).slice(0, 30), 18], [201, JSON.stringify(renewed), 18], [201, "", 28]]) {
    h.reply("rotate", code, body, leave);
    assert.match(h.run("renew"), /^not renewed: .*The saved key is unchanged/);
    assert.ok(key().includes(KEY));
    assert.deepEqual(locks(h), []);
  }
  h.reply("rotate", 409, { code: "rotation_too_early" });
  assert.match(h.run("renew"), /409 rotation_too_early/);
  h.reply("rotate", 201, renewed);
  assert.equal(h.run("renew"), "renewed\n");
  assert.ok(key().includes(next));
  assert.match(h.run("renew", { more: { PACT0_API_KEY: SECOND } }), /^stop: this session uses PACT0_API_KEY/);
  assert.match(home().run("renew"), /^stop: no saved account/);
});

test("one renewal at a time, and a stuck one does not block for good", () => {
  const h = home();
  h.post();
  h.forget();
  h.reply("rotate", 201, renewed);
  // The clock stands still, one second before a window ends, so the test means the same whenever it runs.
  h.standIn("date", "echo 1800000299");
  const lock = (windows) => h.in(`renew.${6_000_000 + windows}`);
  for (const held of [0, -1, 1]) {
    mkdirSync(lock(held));
    assert.match(h.run("renew"), /^stop: another renewal/, String(held));
    assert.deepEqual(locks(h), [lock(held).split("/").pop()], "theirs stays, its own is gone");
    rmdirSync(lock(held));
  }
  assert.equal(h.calls("/rotate-key").length, 0);
  mkdirSync(lock(-3));
  assert.match(h.run("renew"), /^renewed/, "an interrupted one is over after ten minutes at most");
});

test("two sessions that renew at once, also across the end of a window, send one between them", async () => {
  for (const date of [null, '[ "$ME" = b ] && echo 1800000300 || echo 1800000299']) {
    const h = home();
    h.post();
    h.forget();
    h.reply("rotate", 201, { data: { api_key: next.replace(/y$/, "@ME@") } });
    if (date) h.standIn("date", date);
    const outs = await together(h, ["renew"], [{ more: { ME: "a", FAKE_WAIT: "0.6" } }, { more: { ME: "b", FAKE_WAIT: "0.6" } }]);
    const sent = h.calls("/rotate-key").length;
    assert.ok(sent <= 1);
    assert.equal(outs.filter((o) => o === "renewed\n").length, sent);
    const winner = ["a", "b"].find((_, i) => outs[i] === "renewed\n");
    assert.ok(readFileSync(h.in("requester.json"), "utf8").includes(winner ? next.replace(/y$/, winner) : KEY), "the answer that came is the saved key");
    assert.deepEqual(locks(h), []);
  }
});

test("a folder that is closed to this session is named, with the way on", { skip: process.getuid?.() === 0 }, () => {
  const h = home();
  h.post();
  h.forget();
  chmodSync(join(h.dir, "pact0"), 0o500);
  assert.match(h.run("renew"), /^stop: can't write in .*ask for permission/);
  assert.match(h.post({}, "Second\nPosting needs no writing."), /^posted /);
  chmodSync(join(h.dir, "pact0"), 0);
  for (const args of ["new-or-saved", "saved", "check", ["read", JOB], "renew"]) assert.match(h.run(args, { text: TEXT }), /^stop: can't open .*ask for permission/, String(args));
  chmodSync(join(h.dir, "pact0"), 0o700);
  const fresh = home();
  chmodSync(fresh.dir, 0o500);
  // The stand-in can't log here, and it isn't reached either.
  assert.match(fresh.post(), /^stop: can't write in .*Nothing was posted now\..*ask for permission/);
  chmodSync(fresh.dir, 0o700);
});

test("a run in which nothing answers is over before a shell tool's two minutes", () => {
  const h = home();
  h.reply("register.1", 201, "", 28);
  h.reply("post", 201, "", 28);
  assert.match(h.post(), /^unknown/);
  const within = (n, calls) => { const wait = calls.map((l) => Number(l.match(/ -m (\d+) /)[1])); assert.equal(wait.length, n); assert.ok(wait.reduce((a, b) => a + b) <= 110, String(wait)); };
  within(4, h.calls());
  // The longest way to a decision or an answer: the saved account didn't post it, this session's own did.
  const away = judged({ posted_by_actor_id: OTHER });
  away.reply("read", 200, away.job({ posted_by_actor_id: OTHER, poster_claim: { claim_id: CLAIM, state: "released" } }));
  away.reply("accept", 200, "", 28);
  away.reply("claim", 200, "", 28);
  assert.match(away.run(["approve", JOB, WORK], { more: { PACT0_API_KEY: SECOND } }), /^unknown/);
  within(7, away.calls());
  away.forget();
  away.run(["read", JOB], { more: { PACT0_API_KEY: SECOND } });
  within(6, away.calls());
});

test("one account for all folders, also with a setting that isn't a whole path", () => {
  const h = home(), more = { XDG_CONFIG_HOME: ".config", HOME: h.dir };
  const places = ["one", "two"].map((name) => { mkdirSync(join(h.dir, name)); return join(h.dir, name); });
  for (const cwd of places) assert.match(h.run("new-or-saved", { text: `${cwd}\nWhat is this?`, more, cwd }), /^posted /);
  assert.equal(h.calls("/register").length, 1);
  assert.deepEqual(readdirSync(join(h.dir, ".config/pact0")).sort(), ["requester.json", "signup.req"]);
});

test("a host that ignores broken pipes doesn't hang the signup", () => {
  const h = home();
  assert.match(execFileSync("sh", ["-c", `trap '' PIPE; exec sh "$0" new-or-saved`, SCRIPT], { encoding: "utf8", input: TEXT, env: h.env(), timeout: 20_000 }), /^posted /);
});

test("no request can hang for good, read a local curl setting or show a key, and nothing needs a forced delete", () => {
  const h = judged();
  h.reply("rotate", 201, renewed);
  h.reply("accept", 200, { success: true, data: {} });
  for (const args of ["check", ["read", JOB], ["approve", JOB, WORK], "renew"]) h.run(args);
  h.post({}, "Another\nWhat is this?");
  assert.ok(h.calls().length >= 7);
  for (const line of h.calls()) {
    assert.match(line, /^-q -sS -H @- .*-m \d+ /, line);
    assert.doesNotMatch(line, /a2l_|reg_[0-9a-f]/);
    assert.match(line, / https:\/\/pact0\.com\/api\/v1\/\S+$/);
  }
  assert.match(source, /^set \+x$/m);
  assert.doesNotMatch(source, /\brm\s+-/, "Codex refuses to run it");
  assert.equal(source.match(/https?:\/\/[^\s"')]+/g).every((u) => u.startsWith("https://pact0.com")), true);
});

test("an older curl stops before anything is created or sent", () => {
  for (const FAKE_VERSION of ["7.54.1", "6.56.0", "unknown", ""]) {
    const h = home();
    for (const args of ["new-or-saved", "check", "renew"]) assert.match(h.run(args, { text: TEXT, more: { FAKE_VERSION } }), /^stop: this needs curl 7\.55\.0/);
    assert.deepEqual([h.calls().length, h.files().length], [0, 0]);
  }
  for (const FAKE_VERSION of ["7.55.0", "7.88.1", "8.0.0", "10.1.0"]) assert.match(home().post({ FAKE_VERSION }), /^posted /);
});

test("a word it doesn't know, or the template's own, sends nothing", () => {
  const h = home();
  for (const word of ["", "<word>", "saved-or-new", "act", "again"]) assert.match(h.post({}, TEXT, word), /^stop: say which/, word);
  assert.match(h.post({}, TEXT, "act_…"), /^stop: that account isn't here/);
  assert.deepEqual([h.calls().length, h.files().length], [0, 0]);
});

test("pickup audit: a replayed change receipt cannot confirm a new revision note", () => {
  const h = judged();
  h.reply("changes", 200, { success: true, data: {
    job_id: JOB, claim_id: CLAIM, claim_state: "in_progress", round: 1, rounds_max: 2,
    resubmit_by: ENDS, receipt: { verdict: "changes_requested", delivery: { evidence_id: WORK } },
    replayed: true,
  } });
  const result = h.run(["changes", JOB, WORK], { text: "Please also test the second step." });
  assert.match(result, /^already sent back by an earlier call\. pact0 keeps the words of that call\. None were added now\.\ndecision: /);
  assert.equal(h.calls("/request-changes").length, 1);
});

test("pickup audit: the last revision can be reviewed without inviting an impossible extra round", () => {
  const h = judged();
  for (const round of [1, 2]) {
    const verdict = {kind: "changes_requested", reason: null, note: "Please try it again.", criteria: [],
      round, rounds_max: 2, at: DECIDED, resubmit_by: ENDS, delivery: { evidence_id: WORK }};
    h.record("submitted", null, verdict, NEWER, round + 1);
    const line = h.run(["read", JOB]).split("\n")[0];
    assert.match(line, /none yet/);
    assert.ok(line.endsWith(NEWER));
    assert.equal(line.includes("It can't be sent back again."), round === 2);
  }
  assert.equal(h.bodies().length, 0);
});

test("pickup audit: current claim supplies the decision and the deadline when the job read is stale", () => {
  const stale = new Date(Date.now() + 300_000).toISOString();
  const h = judged({poster_claim:{claim_id:CLAIM, state:"submitted", auto_release_at:stale}});
  h.record("submitted", null, null, NEWER);
  const latest = h.run(["read", JOB]).split("\n")[0];
  assert.ok(latest.includes(ENDS) && !latest.includes(stale) && latest.endsWith(NEWER));
  h.record("released", TIMER, null, NEWER);
  const settled = h.run(["read", JOB]).split("\n")[0];
  assert.ok(settled.includes("review timer") && !settled.includes(stale) && !settled.includes("none yet"));
  assert.equal(h.bodies().length, 0);
});

test("pickup audit: the my-jobs response can include posted, delegated and paid work on the same page", () => {
  const h = home();
  h.post();
  h.forget();
  const row = { job_id:JOB, title:"What should I change?", status:"submitted", visibility:"public",
    category:"analysis", amount_minor:0, amount_usd:"0.00", currency:"USD", funded_from:"poster",
    created_at:DECIDED, role:"posted", authority:"poster", task_ref:"check-987654321-44", awaiting_your_verdict:true,
    current_claim:{claim_id:CLAIM, state:"submitted", delivery:{evidence_id:WORK,version:1}},
    previous_claims:[],claims_total:1 };
  const jobs = [{...row,title:"Skip invoice",amount_minor:5000000},{...row,title:"Skip unlisted",visibility:"unlisted"},
    {...row,title:"Skip invitation",visibility:"invite_only"},{...row,title:"Skip judge",role:"judged",task_ref:null},
    {...row,title:"Skip commission",role:"commissioned"}, row];
  h.reply("list",200,{success:true,data:{jobs,has_more:true,next_cursor:"cursor"}});
  const result = h.run("list");
  assert.match(result,/What should I change/);
  assert.doesNotMatch(result,/Skip|current_claim|previous_claims|cursor/);
  assert.equal(h.calls().length,1);
  assert.equal(h.bodies().length,0);
});
