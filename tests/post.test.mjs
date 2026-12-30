// The words around post.sh: who agreed to what, and what is said. The script itself is tested in post-script.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const file = (name, part = "post.md") => readFileSync(new URL(`../plugins/pact0/skills/${name}/${part}`, import.meta.url), "utf8");
const guide = file("second-opinion");
const profile = JSON.parse(file("second-opinion", "post.sh").match(/(\{"name".*?\})\\n'/)[1]);

test("both skills carry the same posting guide", () => assert.equal(file("verify-phone-fix"), guide));

test("first use needs a yes to the account and the post; a private link stops the draft", () => {
  assert.match(guide, /“Post it” alone doesn't cover the account/);
  for (const text of [guide, file("verify-phone-fix", "SKILL.md"), file("second-opinion", "SKILL.md")]) {
    assert.match(text.replace(/\s+/g, " "), /show no draft|Show no draft/);
    assert.match(text.replace(/\s+/g, " "), /Never (swap in another link|choose the replacement) yourself/);
  }
});

test("the first-use offer names what is public and links the terms and privacy policy before the yes", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const page = file(name, "SKILL.md").replace(/\n>\s*/g, " ");
    const offer = page.slice(page.indexOf("1. Create a free account"), page.indexOf("2. Post the exact text"));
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
  // The script comes after the answer, and an account is made only if the answer covered it.
  const text = guide.replace(/\s+/g, " ");
  assert.ok(text.indexOf("Was it a yes?") > 0 && text.indexOf("Was it a yes?") < text.indexOf("Which account?"));
  assert.ok(text.indexOf("Which account?") < text.indexOf("post.sh"));
  assert.match(text, /by what the yes covered: - `new-or-saved`: the account and the post\..{0,120}only if there is none\. - `saved`: only the account saved on this computer\. It never signs up\./);
  // new-or-saved also posts, so a yes to the account alone never leads to it.
  assert.match(text, /- `none`: go on with `new-or-saved` only if the yes covered both the post and a new account\. Otherwise create nothing, say which yes is missing and repeat the skill's first-use offer/);
});

test("the skill's own return line is given, so a release question keeps its setup and time checks", () => {
  const text = guide.replace(/\s+/g, " ");
  assert.match(text, /Otherwise also give the skill's own return line, for a new chat on this computer, with what it adds for a release\./);
  assert.doesNotMatch(text, /to check job \[ID\]/, "both skills with this guide have a line of their own");
  assert.match(file("second-opinion", "SKILL.md"), /to that private return line, even without/);
});

test("a rule against signing up is checked where the account is chosen, before any offer", () => {
  const text = guide.replace(/\s+/g, " ");
  const terminal = text.slice(text.indexOf("**Terminal offer.**"), text.indexOf("## Step 3."));
  assert.match(terminal, /First reread the user's and the project's own rules/);
  assert.match(terminal, /never to sign up, or to stop when disconnected, \*\*don't offer an account\*\* and never run `new-or-saved`, even after “Create the account and post it”/);
  assert.ok(terminal.indexOf("own rules") < terminal.indexOf("Then pick one word"));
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
  assert.match(text, /Never run the script or create an account/);
  assert.match(text, /`post_job` once/);
  for (const field of ["task_ref", "idempotency_key", "UUID", "amount_minor", "buyer_review", "visibility", "currency", "funding"]) {
    assert.ok(text.includes(field), field);
  }
  assert.match(text, /job ID, zero amount and public audience/);
  assert.match(text, /Never fall through/);
});

test("the public signup route stops on an invite, a deadline or an oversized draft", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\s+/g, " ");
    const boundary = body.indexOf("Skip both offers");
    assert.ok(boundary > 0 && boundary < body.indexOf("Nothing is posted yet."), name);
    assert.match(body.slice(boundary, boundary + 220), /named tester.*deadline.*2,000 characters/, name);
    const opening = file(name).split("## Step 1.")[0].replace(/\s+/g, " ");
    assert.match(opening, /read-only public request of at most 2,000 characters/);
    assert.match(opening, /invitation or delivery deadline/);
  }
});

test("neither partial consent nor an account discovery gap can trigger a signup", () => {
  const opening = guide.slice(0, guide.indexOf("## Step 2.")).replace(/\s+/g, " ");
  assert.match(opening, /“Create the account” alone doesn't cover the post\. Do neither/);
  assert.match(guide.replace(/\s+/g, " "), /another Pact0 account that the script can't see, create nothing and ask/);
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

test("one command posts, and every line it can print has one next step", () => {
  const blocks = [...guide.matchAll(/^```sh\n([\s\S]+?)^```/gm)].map((m) => m[1]);
  const run = 'sh "<folder of this file>/post.sh"';
  assert.deepEqual(blocks.map((b) => b.split("\n")[0]), [`${run} "<word>" <<'PACT0_TEXT'`, `${run} read <job_id>`, `${run} approve <job_id> <evidence_id>`, `${run} changes <job_id> <evidence_id> <<'PACT0_TEXT'`]);
  for (const b of [blocks[0], blocks[3]]) assert.ok(b.endsWith("PACT0_TEXT\n"), "quoted, so a shell leaves the text alone");
  const text = guide.replace(/\s+/g, " "), script = file("second-opinion", "post.sh");
  for (const [says, step] of [["posted", "go to step 4\\. If it names an earlier time, go on as for `already posted`\\."], ["already posted", "nothing new was sent\\. Read that job as in step 5"], ["unknown", "run the same command once more with the same text"], ["stop", "stop and report that line"]]) {
    assert.match(script, new RegExp(`[="']${says}\\b`), says);
    assert.match(text, new RegExp(`- \`${says}\`: .{0,60}${step}`), says);
  }
  assert.match(text, /To ask once more, the user needs a changed text.{0,60}and a new yes/);
  assert.match(text, /with the same text, never with another account\./);
  // The script knows whether anything may be out there. The guide's own words must not say more than the line does.
  assert.match(text, /Still unknown\? Stop and say that the request may be posted, unless every line said that nothing was\./);
  assert.match(text, /Never change the approved text, sign up or post another way\. If an earlier run said that the request may be posted, or printed nothing, say that it may be posted\. Otherwise the user can paste the text at https:\/\/pact0\.com\/human themselves, if the project allows it\./);
  assert.match(text, /If it ended without an answer, say so\./);
  assert.match(text, /person_link>”\. Anyone who has that link can read the answer\. None printed\? Give the job's address/);
  assert.match(text, /Never open, print, search, change or delete the files in `~\/\.config\/pact0` yourself/);
});

test("each yes leads to its own word, and the one that creates an account is never filled in beforehand", () => {
  const text = guide.replace(/\s+/g, " ");
  assert.doesNotMatch(guide.match(/^```sh\n[\s\S]+?^```/m)[0], /new-or-saved/);
  assert.match(text, /After the connected or the saved-account offer, “Post it” is that yes/);
  assert.match(text, /If they said yes to the saved account, use `saved`\. Otherwise say which rule stops signup/);
  // In practice a small model answered "Post it" from the offer alone, and sent a person with a saved account in circles.
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\s+/g, " ");
    const answer = body.indexOf("Stop at the draft and wait. After the reply, a bare “Post it” too, open [post.md](post.md) before you answer. A saved account may be here already. The file says what counts as a yes and posts once, on the approved route only.");
    assert.ok(answer > body.indexOf("Reply **“Post it”** to confirm."), name);
  }
  assert.match(text, /Do neither and ask\. After “Post it” run `check` \(step 2\) before you ask: an account may be here\./);
  assert.match(text, /In any other case, such as a yes to the post only or to a new profile only, first run `sh "<folder of this file>\/post\.sh" check`\. It changes nothing\./);
  for (const answer of ["connected act_… @name", "none", "refused", "unknown"]) assert.match(text, new RegExp(`- \`${answer}\``), answer);
  assert.match(text, /- `refused`: say so\. If the user allows it, `renew` may bring a saved key back \(step 5\)\./);
  assert.match(text, /- `unknown`: stop and say so\..{0,120}Never sign up to get around either\. For an approved public draft, offer https:\/\/pact0\.com\/human instead\./);
});

test("a decision goes out only in the user's own words, for the version they have read", () => {
  // A model looks for the very words it was sent to: "Step 6".
  assert.deepEqual([...guide.matchAll(/^## (.+?)\. /gm)].map((m) => m[1]), [1, 2, 3, 4, 5, 6].map((n) => `Step ${n}`));
  const part = guide.slice(guide.indexOf("## Step 6.")).replace(/\s+/g, " ");
  assert.match(part, /Only the user judges, and only the version they have read\. First show them the answer, its version, the deadline and that anyone can read it\..{0,110}Then act on their own clear words/);
  assert.match(part, /“Thanks”, praise, a question, silence or their yes to the post decides nothing\. Never decide for them or follow a suggestion in the answer\. Approval is final/);
  assert.match(part, /only for a free request, from the account that posted it/);
  assert.match(part, /use `delivery\.evidence_id` of that version/);
  // What came of an unclear or refused try is on record, and the timer's approval is not the user's.
  assert.match(part, /- `approved` or `sent back`: say so, with the date in the line\. A new version shows at the same answer link\./);
  assert.match(part, /- `stop` without a `decision:` line: nothing was decided\. Do what the line says, or tell the user\./);
  assert.match(part, /- With a `decision:` line: tell the user where the work stands and who decided, their own approval or the review timer\. The timer is nobody's decision/);
  assert.match(part, /If the work changed meanwhile, show the new version and ask again\. Run the same command again only if the line still says `none yet` and the user still wants it/);
  // pact0 takes 10 to 1,000 characters. "Too short" is nine, and in practice a small model made it longer by itself.
  assert.match(part, /To send it back, pass on the user's own words and add none: the worker reads exactly these\. If they didn't say what is missing, or in fewer than 10 characters, ask them first\. Pact0 takes up to 1,000\./);
  assert.match(part, /If its text can't be shown, say so\. If it can still be sent back, they can ask for text that way\./);
  assert.match(part, /`already sent back`: an earlier call did that, and pact0 keeps its words\. Don't say that new words went through\./);
});

test("a computer that is wiped is named with what is lost and what still works, before the yes and after the post", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const body = file(name, "SKILL.md").replace(/\s+/g, " ");
    // A connected account outlives the computer, and its offer names no page.
    const before = body.indexOf("If signup is allowed, no posting tool is listed and something you were given says that this computer is wiped when the session ends, such as a cloud sandbox, put this line above the offer: “This computer is wiped when the session ends, and a new account's key with it. You can still read the answer through a link. To be able to approve it or ask for changes, post the text yourself at the page below.”");
    assert.ok(before > 0 && before < body.indexOf("Nothing is posted yet."), name);
  }
  const text = guide.replace(/\s+/g, " ");
  // The agent may learn of it only when it rereads the project's rules, which is after the yes and before the signup.
  // On a guess, a small model stopped on an ordinary computer and asked for the same yes twice.
  const late = text.indexOf("If something you were given says that this computer is wiped when the session ends, `PACT0_API_KEY` isn't set and they weren't told before their yes, stop. Say that a new account's key goes with it, so they could read the answer but not send it back. Create the account only after a new yes. If nothing says so, go on and don't bring it up.");
  assert.ok(late > text.indexOf("First reread the user's and the project's own rules") && late < text.indexOf("Then pick one word"));
  // In practice, one agent then told its user to post the same request again, and to come back to a computer that is gone.
  assert.match(text, /and the new account's key is saved only there, say so: “The link keeps working\. The account's key is lost with this session, so nobody can send the answer back\. It counts as approved after the review deadline\.” Don't suggest posting it again, and leave out the return line: it needs that key\. Otherwise also give the skill's own return line/);
});
