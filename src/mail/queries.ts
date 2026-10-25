import type { OutreachStatus } from "@/lib/campaigns";
import { sql } from "@/lib/db";
import { listMailboxes, type Mailbox } from "./mailboxes";
import { FOLLOW_UP_DAYS, MAX_STEPS, outgoingFacts, recipientProblems, sendProblems } from "./send";

// Reads for the mail pages and components. Nothing here returns a mailbox secret.

// Same rule as the product list: an address on the product's own domain first, else the first one found.
const defaultEmailOf = sql`
  (select c.value from contacts c where c.product_id = p.id and c.kind = 'email'
   order by (c.value like '%@' || split_part(p.key, '/', 1)) desc, c.id limit 1)
`;

export type ComposerMailbox = Pick<Mailbox, "id" | "label" | "from_name" | "from_email" | "paused" | "sent_24h" | "daily_limit">;

export type ComposerData = {
  outreach: {
    id: number;
    status: OutreachStatus;
    campaign_id: number;
    campaign: string;
    sender_name: string | null;
    product_id: number;
    product: string;
    first_name: string | null;
    notes: string | null;
    /** The outreach's own address, else the product's default one. */
    email: string | null;
  };
  /** The step the composer writes, or null when all MAX_STEPS went out. */
  step: number | null;
  firstSubject: string | null;
  lastSentAt: Date | null;
  lastMailboxId: number | null;
  /** Reasons the next email can't go out whatever it says (reply, suppression, spacing…). */
  blockers: string[];
  /** The same, as of the follow-up date: what waiting won't fix. */
  hardBlockers: string[];
  /** When a follow-up may go out, if that's still ahead. */
  followUpAt: Date | null;
  draft: {
    id: number;
    status: "draft" | "scheduled" | "failed";
    mailbox_id: number | null;
    template_id: number | null;
    to_email: string;
    subject: string;
    body_text: string;
    error: string | null;
    scheduled_at: Date | null;
  } | null;
  templates: { id: number; name: string; step: number; subject: string; body: string }[];
  mailboxes: ComposerMailbox[];
};

export async function getComposerData(outreachId: number): Promise<ComposerData | null> {
  const [outreach] = await sql<ComposerData["outreach"][]>`
    select o.id::int as id, o.status, o.campaign_id::int as campaign_id, c.name as campaign, c.sender_name,
      p.id::int as product_id, p.name as product, o.first_name, o.notes,
      coalesce(o.contact_email, ${defaultEmailOf}) as email
    from outreach o join campaigns c on c.id = o.campaign_id join products p on p.id = o.product_id
    where o.id = ${outreachId}
  `;
  if (!outreach) return null;

  const sent = await sql<{ step: number; subject: string; sent_at: Date; mailbox_id: number | null; status: string; to_email: string }[]>`
    select step, subject, sent_at, mailbox_id::int as mailbox_id, status, to_email from messages
    where outreach_id = ${outreachId} and direction = 'out' and sent_at is not null and step is not null order by step
  `;
  const last = sent.at(-1);
  const step = (last?.step ?? 0) < MAX_STEPS ? (last?.step ?? 0) + 1 : null;

  const [draft] = step
    ? await sql<NonNullable<ComposerData["draft"]>[]>`
        select id::int as id, status, mailbox_id::int as mailbox_id, template_id::int as template_id, to_email,
          subject, body_text, error, scheduled_at
        from messages where outreach_id = ${outreachId} and direction = 'out' and step = ${step}
      `
    : [];
  const address = (draft?.to_email || last?.to_email || outreach.email || "").toLowerCase();
  const [facts] = await sql<{ suppressed: string | null; sent_to_address: number; has_reply: boolean }[]>`
    select (select reason from suppressions where email = ${address}) as suppressed,
      (select count(*)::int from messages where direction = 'out' and step is not null and sent_at is not null
         and lower(to_email) = ${address}) as sent_to_address,
      exists (select 1 from messages where outreach_id = ${outreachId} and direction = 'in'
              and classification in ('reply', 'opt_out')) as has_reply
  `;

  const [templates, mailboxes] = await Promise.all([
    step
      ? sql<ComposerData["templates"]>`
          select id::int as id, name, step, subject, body from templates
          where campaign_id = ${outreach.campaign_id} and step = ${step} order by id
        `
      : Promise.resolve([]),
    listMailboxes(),
  ]);

  const now = new Date();
  const dueAt = step && step > 1 && last ? new Date(last.sent_at.getTime() + FOLLOW_UP_DAYS * 86_400_000) : null;
  const followUpAt = dueAt && dueAt > now ? dueAt : null;
  const problemsAt = (at: Date) =>
    step
      ? recipientProblems(
          {
            step,
            suppressed: address ? facts.suppressed : null,
            has_reply: facts.has_reply,
            outreach_status: outreach.status,
            prev_status: last?.status ?? null,
            prev_sent_at: last?.sent_at ?? null,
            sent_to_address: facts.sent_to_address,
          },
          at,
        )
      : [];

  return {
    outreach,
    step,
    firstSubject: sent[0]?.subject ?? null,
    lastSentAt: last?.sent_at ?? null,
    lastMailboxId: last?.mailbox_id ?? null,
    blockers: problemsAt(now),
    hardBlockers: problemsAt(followUpAt ?? now),
    followUpAt,
    draft: draft ?? null,
    templates,
    mailboxes: mailboxes.map(({ id, label, from_name, from_email, paused, sent_24h, daily_limit }) => ({
      id,
      label,
      from_name,
      from_email,
      paused,
      sent_24h,
      daily_limit,
    })),
  };
}

export type ThreadMessage = {
  id: number;
  direction: "out" | "in";
  status: "draft" | "scheduled" | "sent" | "failed" | "received" | "bounced";
  step: number | null;
  from_email: string;
  to_email: string;
  subject: string;
  body_text: string;
  classification: "reply" | "auto_reply" | "opt_out" | "bounce" | null;
  handled_at: Date | null;
  scheduled_at: Date | null;
  sent_at: Date | null;
  received_at: Date | null;
  error: string | null;
  suppressed: boolean;
  mailbox: string | null;
};

export type OutreachHead = {
  id: number;
  status: OutreachStatus;
  product_id: number;
  product: string;
  website: string;
  campaign: string;
  first_name: string | null;
  notes: string | null;
};

export async function getOutreachHead(outreachId: number) {
  const [row] = await sql<OutreachHead[]>`
    select o.id::int as id, o.status, p.id::int as product_id, p.name as product, p.website, c.name as campaign,
      o.first_name, o.notes
    from outreach o join products p on p.id = o.product_id join campaigns c on c.id = o.campaign_id
    where o.id = ${outreachId}
  `;
  return row ?? null;
}

/** Every email of an outreach except unsent drafts, oldest first. */
export async function getThread(outreachId: number) {
  return sql<ThreadMessage[]>`
    select m.id::int as id, m.direction, m.status, m.step, m.from_email, m.to_email, m.subject, m.body_text,
      m.classification, m.handled_at, m.scheduled_at, m.sent_at, m.received_at, m.error,
      exists (select 1 from suppressions s where s.email = lower(m.from_email)) as suppressed,
      mb.from_email as mailbox
    from messages m left join mailboxes mb on mb.id = m.mailbox_id
    where m.outreach_id = ${outreachId} and not (m.direction = 'out' and m.status = 'draft')
    order by coalesce(m.sent_at, m.received_at, m.scheduled_at, m.created_at), m.id
  `;
}

export type ListedMessage = ThreadMessage & {
  outreach_id: number;
  product_id: number;
  product: string;
  campaign: string;
  mailbox_name: string | null;
};

const listed = sql`
  select m.id::int as id, m.outreach_id::int as outreach_id, p.id::int as product_id, p.name as product,
    c.name as campaign, m.direction, m.step, m.status, m.classification, m.from_email, m.to_email, m.subject,
    m.body_text, m.error, m.scheduled_at, m.sent_at, m.received_at, m.handled_at,
    exists (select 1 from suppressions s where s.email = lower(m.from_email)) as suppressed,
    mb.from_email as mailbox, mb.from_name as mailbox_name
  from messages m
  join outreach o on o.id = m.outreach_id
  join products p on p.id = o.product_id
  join campaigns c on c.id = o.campaign_id
  left join mailboxes mb on mb.id = m.mailbox_id
`;

export type DraftItem = ListedMessage & { problems: string[] };

/** What the /mail page shows: drafts to approve, the send queue, replies and recent sends. */
export async function getMailOverview() {
  const [drafts, facts, scheduled, inbox, recent, mailboxes, [followups]] = await Promise.all([
    sql<ListedMessage[]>`${listed} where m.direction = 'out' and m.status in ('draft', 'failed') order by m.step, m.created_at`,
    outgoingFacts(sql, sql`where m.direction = 'out' and m.status in ('draft', 'failed')`),
    sql<ListedMessage[]>`${listed} where m.status = 'scheduled' order by m.scheduled_at, m.id`,
    sql<ListedMessage[]>`
      ${listed} where m.direction = 'in'
      order by (m.handled_at is null) desc, m.received_at desc limit 100
    `,
    sql<ListedMessage[]>`
      ${listed} where m.direction = 'out' and m.sent_at is not null order by m.sent_at desc limit 50
    `,
    listMailboxes(),
    sql<{ due: number; no_template: number }[]>`
      select count(*)::int as due,
        count(*) filter (where not exists (
          select 1 from templates t where t.campaign_id = o.campaign_id and t.step = last.step + 1))::int as no_template
      from outreach o
      join lateral (
        select m.step from messages m where m.outreach_id = o.id and m.direction = 'out' and m.sent_at is not null and m.step is not null
        order by m.step desc limit 1
      ) last on true
      where o.status = 'contacted' and o.next_step_at <= now() and last.step < ${MAX_STEPS}
        and not exists (select 1 from messages x where x.outreach_id = o.id and x.direction = 'out' and x.step = last.step + 1)
    `,
  ]);
  const problems = new Map(facts.map((f) => [f.id, sendProblems(f)]));
  return {
    drafts: drafts.map((d): DraftItem => ({ ...d, problems: problems.get(d.id) ?? [] })),
    scheduled,
    inbox,
    recent,
    mailboxes,
    followups,
  };
}

/** Drafts waiting for approval and answers to outreach not looked at yet: the badge on the Outreach tab. */
export async function getOutreachCounts() {
  const [row] = await sql<{ drafts: number; unhandled: number }[]>`
    select
      (select count(*)::int from messages where direction = 'out' and status in ('draft', 'failed')) as drafts,
      (select count(*)::int from messages where direction = 'in' and handled_at is null) as unhandled
  `;
  return row;
}
