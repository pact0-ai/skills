// SPDX-License-Identifier: Apache-2.0
// Host code only. Bind one of these per authenticated chat, never per model
// invocation. The host owns the signal, context, UI and authorized transport.
import { workerInbox } from "./worker-inbox.mjs";

const off = Object.freeze({ state: "off" });
const valid = (value) => typeof value === "string" && value.trim() !== "" && !value.includes("\0");
const claim = (value) => typeof value === "string" && /^clm_[0-9A-HJKMNP-TV-Z]{26}$/.test(value);

export function openWorkerSession({ current, db, signal, getKey, request, now }) {
  if (typeof current !== "function" || !(signal instanceof AbortSignal) || signal.aborted) return null;
  const { ownerId, chatId, project, workerId } = current() ?? {};
  if (
    ![ownerId, chatId, project].every(valid) ||
    typeof workerId !== "string" ||
    !/^act_[0-9A-HJKMNP-TV-Z]{26}$/.test(workerId)
  )
    return null;

  // A host must abort on ANY change of audience or identity, including a
  // switch away and back. Never trust a flag or ID provided by the model.
  function bound() {
    if (signal.aborted) return null;
    const chat = current();
    return chat?.privateChat === true &&
      chat.ownerId === ownerId &&
      chat.chatId === chatId &&
      chat.project === project &&
      chat.workerId === workerId
      ? chat
      : null;
  }
  if (!bound()) return null;
  // Keep the privacy boundary independent of the optional local database.
  // Never create a temporary preference if durable storage fails.
  const privateHere = () => bound()?.auth === "worker_key";
  let inbox;
  function preferences() {
    return (inbox ??= workerInbox({ db, workerId, project, session: bound, now }));
  }
  function stop() {
    if (!bound()) return false;
    try {
      return preferences().stop();
    } catch {
      return false; // The owner must not be told a stop was saved.
    }
  }
  if (!privateHere()) return Object.freeze({ stop });
  let started = false;

  async function onChatStart(render) {
    if (started || !privateHere() || typeof render !== "function") return off;
    started = true;
    try {
      return await preferences().check({ signal, getKey, request, render });
    } catch {
      return privateHere() ? { state: "unavailable" } : off;
    }
  }

  // This is a gate around the host's EXISTING authorized operation, never
  // an extra request. The callback must dispatch immediately with the signal.
  // Normalized REST JSON or MCP CallToolResult only. Never read free text.
  async function run(meta, dispatch, present, showChoice) {
    const { operation, authorized, claimId, transport, fresh, oneOff } = meta ?? {};
    if (
      authorized !== true ||
      !["home", "get_status", "submit_evidence"].includes(operation) ||
      !["rest", "mcp"].includes(transport) ||
      typeof dispatch !== "function" ||
      typeof present !== "function" ||
      (operation === "submit_evidence" && !claim(claimId)) ||
      !privateHere()
    )
      return off;
    started = true;
    // Once dispatched the operation might have committed. Surface uncertainty
    // to the host without forwarding exceptions, credentials or retry advice.
    const uncertain = { state: "unconfirmed" };
    let key;
    try {
      key = await getKey(workerId);
    } catch {
      return privateHere() ? { state: "reconnect" } : off;
    }
    if (!privateHere()) return off;
    if (typeof key !== "string" || !/^[\x21-\x7e]+$/.test(key)) return { state: "reconnect" };
    let reply;
    try {
      reply = await dispatch({ operation, claimId, key, signal });
    } catch {
      return uncertain;
    }
    if (!privateHere()) return uncertain;
    const data =
      transport === "rest"
        ? reply?.success === true && reply.data
        : reply && (reply.isError === undefined || reply.isError === false) && reply.structuredContent;
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      (operation === "submit_evidence" && data.claim_id !== claimId) ||
      (operation === "home" && data.your_account?.id !== workerId)
    )
      return uncertain;

    // Present the receipt first, even if the optional UI fails. The host
    // reports priority from the result and local queue, never from chat text.
    let flags;
    try {
      flags = present(structuredClone(data));
    } catch {
      return { state: "unshown" };
    }
    if (!privateHere() || flags?.shown !== true) return { state: "unshown" };
    if (typeof showChoice !== "function") return { state: "shown", offered: false };
    const report = {
      operation,
      workerId,
      project,
      claimId,
      signal,
      requested: true,
      success: true,
      fresh,
      oneOff,
      workDue: flags.workDue,
      jobQuestion: flags.jobQuestion,
    };
    try {
      const offered = preferences().offer(report, data, showChoice);
      return { state: "shown", offered };
    } catch {
      return { state: "shown", offered: false, choiceUnavailable: true };
    }
  }

  return Object.freeze({ run, onChatStart, stop });
}
