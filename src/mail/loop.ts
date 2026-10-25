import { sleep } from "@/lib/http";
import { createDueFollowups } from "./followups";
import { sendDue } from "./send";
import { syncAll } from "./sync";

/** How often approved emails are checked for sending; with one send per mailbox per tick this is also the pace. */
const SEND_EVERY_MS = 60_000;
/** How often inboxes are read and due follow-ups are drafted. */
const SYNC_EVERY_MS = 5 * 60_000;

const log = (label: string, stats: object) => console.log(`mail ${label}`, stats);

/** One round: read replies first (a reply stops the follow-up), then draft due follow-ups. */
export async function syncAndDraft() {
  const sync = await syncAll();
  const followups = await createDueFollowups();
  return { sync, followups };
}

/**
 * Runs forever: sends approved emails every minute and syncs inboxes every five. Errors are logged and the loop
 * keeps going. The worker starts this next to its collect/enrich loop.
 */
export async function runMailLoop() {
  let nextSync = 0;
  for (;;) {
    try {
      if (Date.now() >= nextSync) {
        nextSync = Date.now() + SYNC_EVERY_MS;
        const { sync, followups } = await syncAndDraft();
        if (sync.replies || sync.optOuts || sync.bounces || sync.autoReplies || sync.errors.length) log("sync", sync);
        if (followups.created || followups.noTemplate) log("followups", followups);
      }
      const sent = await sendDue();
      if (sent.due) log("send", sent);
    } catch (err) {
      console.error("mail step failed:", err);
    }
    await sleep(SEND_EVERY_MS);
  }
}
