"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createDueFollowups } from "@/mail/followups";
import { markHandled, suppressFromMessage } from "@/mail/inbox";
import { deleteMailbox, saveMailbox, setMailboxLimit, setMailboxPaused, testMailbox } from "@/mail/mailboxes";
import { dropImap } from "@/mail/pool";
import { moveMessage, setFlag } from "@/mail/reader";
import { approveDrafts, deleteDraft, noteError, saveDraft, sendMessage, unschedule } from "@/mail/send";
import { syncAll } from "@/mail/sync";

// PrLc runs locally for one person, so these actions have no auth check (like src/app/actions.ts).
// Add one before deploying it anywhere reachable: these send email from the user's own mailboxes.

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const int = (formData: FormData, key: string) => Number(text(formData, key));

function assertId(id: number) {
  if (!Number.isInteger(id) || id <= 0) throw new Error(`Invalid id: ${id}`);
}

// Mailboxes

/** Google shows app passwords as "abcd efgh ijkl mnop"; the spaces aren't part of it. */
const appPassword = (raw: string) => (/^\s*[a-z]{4}( [a-z]{4}){3}\s*$/.test(raw) ? raw.replace(/\s/g, "") : raw.trim());

export type MailboxFormState = { ok: boolean; message: string; smtp?: string | null; imap?: string | null } | null;

export async function saveMailboxAction(_prev: MailboxFormState, formData: FormData): Promise<MailboxFormState> {
  const result = await saveMailbox({
    label: text(formData, "label"),
    from_name: text(formData, "from_name"),
    from_email: text(formData, "from_email"),
    username: text(formData, "username"),
    password: appPassword(String(formData.get("password") ?? "")),
    smtp_host: text(formData, "smtp_host"),
    smtp_port: int(formData, "smtp_port"),
    smtp_secure: text(formData, "smtp_secure") === "true",
    imap_host: text(formData, "imap_host"),
    imap_port: int(formData, "imap_port"),
    imap_secure: text(formData, "imap_secure") === "true",
    daily_limit: int(formData, "daily_limit"),
    append_sent: text(formData, "append_sent") === "true",
  });
  if (!result.ok) return { ok: false, message: result.error, smtp: result.smtp, imap: result.imap };
  dropImap(result.id);
  refresh();
  return { ok: true, message: "SMTP ve IMAP girişi çalışıyor; posta kutusu kaydedildi." };
}

export type TestState = { smtp: string | null; imap: string | null } | null;

export async function testMailboxAction(id: number): Promise<TestState> {
  assertId(id);
  const result = await testMailbox(id);
  refresh();
  return result;
}

export async function setMailboxPausedAction(id: number, paused: boolean) {
  assertId(id);
  await setMailboxPaused(id, paused);
  refresh();
}

export async function setMailboxLimitAction(id: number, formData: FormData) {
  assertId(id);
  await setMailboxLimit(id, int(formData, "daily_limit"));
  refresh();
}

export async function deleteMailboxAction(id: number) {
  assertId(id);
  dropImap(id);
  await deleteMailbox(id);
  refresh();
}

// Writing and sending

export type ComposeState = { ok: boolean; message: string; problems?: string[] } | null;

/** The composer's form: "save" keeps a draft, "send" saves and sends it now after every check. */
export async function composeAction(_prev: ComposeState, formData: FormData): Promise<ComposeState> {
  const templateId = int(formData, "template_id");
  const saved = await saveDraft({
    outreachId: int(formData, "outreach_id"),
    step: int(formData, "step"),
    mailboxId: int(formData, "mailbox_id"),
    templateId: Number.isInteger(templateId) && templateId > 0 ? templateId : null,
    to: text(formData, "to"),
    subject: text(formData, "subject"),
    body: String(formData.get("body") ?? ""),
  });
  if (!saved.ok) return { ok: false, message: saved.error };
  if (text(formData, "intent") !== "send") {
    refresh();
    return { ok: true, message: "Taslak kaydedildi. Outreach sayfasından onaylayabilir ya da buradan gönderebilirsin." };
  }
  const sent = await sendMessage(saved.id);
  if (!sent.ok) await noteError(saved.id, sent.error);
  refresh();
  return sent.ok ? { ok: true, message: "Gönderildi." } : { ok: false, message: sent.error, problems: sent.problems };
}

/** Approves the drafts the user ticked, after reading them. */
export async function approveDraftsAction(formData: FormData) {
  const ids = formData.getAll("id").map(Number).filter((id) => Number.isInteger(id) && id > 0);
  await approveDrafts(ids);
  refresh();
}

export async function deleteDraftAction(id: number) {
  assertId(id);
  await deleteDraft(id);
  refresh();
}

export async function unscheduleAction(id: number) {
  assertId(id);
  await unschedule(id);
  refresh();
}

export async function sendNowAction(id: number) {
  assertId(id);
  const result = await sendMessage(id);
  if (!result.ok) await noteError(id, result.error);
  refresh();
}

// Inbox

/** Reads every inbox now, then drafts the follow-ups that became due (a reply found here cancels its follow-up). */
export async function syncNowAction() {
  await syncAll();
  await createDueFollowups();
  refresh();
}

export async function draftFollowupsAction() {
  await createDueFollowups();
  refresh();
}

export async function markHandledAction(id: number) {
  assertId(id);
  await markHandled(id);
  refresh();
}

export async function suppressAction(id: number) {
  assertId(id);
  await suppressFromMessage(id);
  refresh();
}

// Mail client (the inbox reads IMAP live; these change flags and folders on the server)

function assertMessage(box: number, path: string, uid: number) {
  assertId(box);
  assertId(uid);
  if (!path || path.length > 500) throw new Error("Invalid folder");
}

/** Read / unread. Opening a message marks it read, like any mail client. */
export async function setSeenAction(box: number, path: string, uid: number, seen: boolean) {
  assertMessage(box, path, uid);
  await setFlag(box, path, uid, "\\Seen", seen);
  refresh();
}

/** Marks a message unread and closes it (left open, the view would mark it read again). */
export async function markUnreadAction(box: number, path: string, uid: number, back: string) {
  assertMessage(box, path, uid);
  await setFlag(box, path, uid, "\\Seen", false);
  redirect(back.startsWith("/mail") ? back : "/mail");
}

/** Moves a message (a folder path, or "\\Archive" / "\\Trash") and goes back to the list it came from. */
export async function moveMessageAction(box: number, path: string, uid: number, back: string, formData: FormData) {
  assertMessage(box, path, uid);
  const destination = text(formData, "destination");
  if (!destination) return;
  await moveMessage(box, path, uid, destination);
  redirect(back.startsWith("/mail") ? back : "/mail");
}
