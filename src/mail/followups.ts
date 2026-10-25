import { placeholderValues } from "@/lib/campaigns";
import { sql } from "@/lib/db";
import { renderEmail, senderNameOf } from "./render";
import { FOLLOW_UP_DAYS, MAX_STEPS, threadOf } from "./send";

/**
 * Writes the next follow-up as a draft for every thread that's due: sent at least FOLLOW_UP_DAYS ago, no
 * reply, fewer than MAX_STEPS emails, not suppressed. Nothing is sent; the user reads and approves them.
 * The draft uses the campaign's first template for that step and the mailbox the thread started from.
 */
export async function createDueFollowups() {
  const due = await sql<
    {
      outreach_id: number;
      step: number;
      first_name: string | null;
      notes: string | null;
      product: string;
      campaign: string;
      sender_name: string | null;
      to_email: string;
      mailbox_id: number | null;
      from_email: string;
      from_name: string | null;
      template_id: number | null;
      template_subject: string | null;
      template_body: string | null;
    }[]
  >`
    select o.id::int as outreach_id, last.step + 1 as step, o.first_name, o.notes, p.name as product,
      c.name as campaign, c.sender_name, last.to_email, mb.id::int as mailbox_id,
      coalesce(mb.from_email, last.from_email) as from_email, mb.from_name,
      t.id::int as template_id, t.subject as template_subject, t.body as template_body
    from outreach o
    join products p on p.id = o.product_id
    join campaigns c on c.id = o.campaign_id and c.archived_at is null
    join lateral (
      select m.step, m.mailbox_id, m.to_email, m.from_email, m.sent_at from messages m
      where m.outreach_id = o.id and m.direction = 'out' and m.sent_at is not null and m.step is not null
      order by m.step desc limit 1
    ) last on true
    left join mailboxes mb on mb.id = last.mailbox_id
    left join lateral (
      select t.id, t.subject, t.body from templates t
      where t.campaign_id = o.campaign_id and t.step = last.step + 1 order by t.id limit 1
    ) t on true
    where o.status = 'contacted' and o.next_step_at <= now()
      and last.step < ${MAX_STEPS}
      and last.sent_at <= now() - make_interval(days => ${FOLLOW_UP_DAYS})
      and not exists (select 1 from messages x where x.outreach_id = o.id and x.direction = 'out' and x.step = last.step + 1)
      and not exists (select 1 from messages r
                      where r.outreach_id = o.id and r.direction = 'in' and r.classification in ('reply', 'opt_out'))
      and not exists (select 1 from suppressions s where s.email = lower(last.to_email))
    order by o.next_step_at
  `;

  const stats = { due: due.length, created: 0, noTemplate: 0 };
  for (const row of due) {
    if (!row.template_id) {
      stats.noTemplate++;
      continue;
    }
    const thread = await threadOf(sql, row.outreach_id, row.step);
    const values = placeholderValues({
      first_name: row.first_name,
      contact_email: row.to_email,
      product: row.product,
      notes: row.notes,
      sender_name: senderNameOf(row.sender_name, row.from_name),
      campaign: row.campaign,
    });
    const email = renderEmail(
      { subject: row.template_subject!, body: row.template_body! },
      values,
      { step: row.step, firstSubject: thread.firstSubject },
    );
    const inserted = await sql`
      insert into messages (outreach_id, mailbox_id, direction, status, step, from_email, to_email, subject, body_text, template_id)
      values (${row.outreach_id}, ${row.mailbox_id}, 'out', 'draft', ${row.step}, ${row.from_email}, ${row.to_email},
        ${email.subject}, ${email.body}, ${row.template_id})
      on conflict (outreach_id, step) where direction = 'out' do nothing
    `;
    stats.created += inserted.count;
  }
  return stats;
}
