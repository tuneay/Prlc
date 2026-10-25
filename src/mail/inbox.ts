import { sql } from "@/lib/db";
import { isEmail } from "./render";

/** The user looked at an incoming email (or decided a "no thanks" suggestion isn't one). */
export async function markHandled(messageId: number) {
  await sql`update messages set handled_at = now() where id = ${messageId} and direction = 'in'`;
}

/**
 * Confirms a "no thanks / unsubscribe": the address we wrote to and the one that answered are never emailed
 * again in any campaign, and the outreach becomes "not interested".
 */
export async function suppressFromMessage(messageId: number) {
  await sql.begin(async (tx) => {
    const [m] = await tx<{ outreach_id: number; from_email: string; subject: string; classification: string | null }[]>`
      select outreach_id::int as outreach_id, from_email, subject, classification from messages
      where id = ${messageId} and direction = 'in'
    `;
    if (!m) return;
    const sentTo = await tx<{ to_email: string }[]>`
      select distinct lower(to_email) as to_email from messages
      where outreach_id = ${m.outreach_id} and direction = 'out' and sent_at is not null
    `;
    const reason = m.classification === "bounce" ? "bounced" : /unsubscribe/i.test(m.subject) ? "unsubscribed" : "replied_no";
    const emails = new Set(sentTo.map((r) => r.to_email));
    if (m.classification !== "bounce" && isEmail(m.from_email)) emails.add(m.from_email.toLowerCase());
    for (const email of emails) {
      await tx`insert into suppressions (email, reason) values (${email}, ${reason}) on conflict (email) do nothing`;
    }
    if (m.classification !== "bounce") {
      await tx`update outreach set status = 'not_interested', next_step_at = null where id = ${m.outreach_id}`;
    }
    await tx`
      delete from messages where outreach_id = ${m.outreach_id} and direction = 'out' and status in ('draft', 'scheduled', 'failed')
    `;
    await tx`update messages set handled_at = now() where id = ${messageId}`;
  });
}
