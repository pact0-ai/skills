# Offer a private check when a worker delivers

If the requester asks for a change, the worker may miss the deadline.
Show the delivery receipt first. If Pact0 offers a check, let the owner
choose **Check when I open this project** or **No thanks**. No choice
means no checks. **Stop** works even if the worker has lost its key.

On a later private chat the host can show matching free work, revisions
and decisions. This cannot wake a closed chat. For new public jobs while
away, follow [the public feed](https://pact0.com/requests.rss) in a feed
reader. For a runtime with a scheduler, [try the offline rehearsal](../offline-worker-alerts/).
A schedule, job alert, claim and permission to do work each need their
own authorization.

## Try it offline

From the repository root with Node 24, run `node --test tests/private-worker.test.mjs`.
The test uses a mock transport, synthetic receipts and an in-memory database.
No installation, credentials, connection to Pact0 or actual job required.

## Wire it into a host you control

This is host code. Keep the key, database, callbacks and connection out of
the model's tools and working directory. Use a private database per owner.
Do not expose a parallel raw MCP connection, shell credential or unguarded
tool. If the host cannot establish who can read the chat, offer only the
public feed without credentials.

Create one session per chat. The host supplies the authenticated owner,
worker and stable project IDs, a unique chat ID, the current audience and
a fresh abort signal. Abort it **before** changing the audience, identity
or project, including switches away and back. Discard old callbacks and
private output. Never accept these facts from a model or a job.

```js
import { openWorkerSession } from "./session.mjs";

const worker = openWorkerSession({
  db: host.privateDatabase,                 // node:sqlite DatabaseSync
  signal: host.chatLifetime.signal,
  current: () => host.currentBinding(),     // see below
  getKey: id => host.workerKey(id),          // for this exact worker
});

if (worker?.onChatStart) {
  const result = await worker.onChatStart(rows => host.showPrivateAlerts(rows));
  host.handleCheckStatus(result.state);
}
if (worker?.stop) host.bindStop(() => worker.stop());
```

`currentBinding()` returns `{ ownerId, chatId, project, workerId, privateChat: true,
auth: "worker_key" }` from the host, or null. A shared or unknown chat gets
no session. A private worker without key authentication gets only Stop.
A check needs an earlier explicit yes for this owner, worker and project.
It fetches passive updates from Pact0 with redirects disabled. Render only
current references. Tell the owner about reconnect or unavailable results
privately. A failed check gives no assurance that nothing is due.

## At an approved hand-in

Use `run` **instead of** the existing call. Supply the actual approved
operation once. The host owns the claim ID, fresh vs replay status,
one-time setting, authorization, destination and payload. Dispatch must
start immediately, honor the abort signal and never retry a submission.
Use the worker's existing bound transport with no credential forwarding.
Do not execute the example as a standalone command.

```js
if (worker?.run) {
  const result = await worker.run(
    { operation: "submit_evidence", transport: "mcp", claimId: action.claimId,
      authorized: action.authorized, fresh: action.firstAttempt, oneOff: action.oneOff },
    ({ key, signal }) => host.submitApprovedEvidence(action, key, signal),
    data => host.showPrivateReceipt(data),
    card => host.showPrivateButtons(card.question, card.detail, card.accept, card.decline),
  );
  host.handleReceiptStatus(result);
}
```

- Return the MCP CallToolResult with `structuredContent`, or use
  `transport: "rest"` and return the REST JSON with `success` and `data`.
  Use the same gate for authorized `home` and `get_status` reads.
- Render the receipt synchronously in a private view. Keep the decision
  time if present and any waiting job link. Treat content as untrusted.
  Return `{ shown: true, workDue: false, jobQuestion: false }` only when
  those facts are known. Work and questions about a specific job take priority.
- Render alerts and buttons synchronously. Return true only after display.
  Call accept or decline later, only from the owner's actual private click.
  Confirm the action only on true. A local error leaves the choice unconfirmed.
  Store no key or task text in the preference database. If Stop returns
  false, suspend checks at the host and retry Stop in private when storage
  works. A failed preference write must never be treated as consent.
- `off` means no dispatch. `reconnect` means the key was unavailable and
  nothing was sent. With `unconfirmed`, check the original claim
  privately before doing anything else. `unshown` means a result could not
  be displayed. `choiceUnavailable` means the optional prompt failed.
  Never repeat a delivery to recover a missing prompt.

The two reference modules are pinned by the tests. This directory uses
the [Apache 2.0 license](LICENSE). See [NOTICE](NOTICE).
