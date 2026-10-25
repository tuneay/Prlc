-- The first campaign: Upvera. The panel's old single-list state (products.status / products.notes) moves into
-- its outreach rows, and its templates come from the example emails in
-- "reports/Kurucuların cold email yanıt psikolojisi.md". products.status and products.notes stay in the table
-- but the panel no longer reads or writes them.

-- The founder's first name for {{first_name}}, when the user knows it. Null: the panel guesses it from
-- contact_email ("tuna.akgun@…" → "Tuna") and falls back to "there".
alter table public.outreach add column first_name text;

insert into public.campaigns (name, website, pitch, sender_name)
values (
  'Upvera',
  'https://upvera.co',
  'Kurucuların her gün tek satırla ilerlemesini paylaştığı build-in-public platformu. GitHub, App Store, Vercel '
    || 've npm''den gelen iş doğrulanıp herkese açık bir kayda mühürlenir. Görünürlük hiçbir planda satın '
    || 'alınamaz: upvote değil kanıt. Henüz erken aşamada; dağıtım ya da kitle vaat etme.',
  'Tuna'
)
on conflict (name) do nothing;

-- Every product someone already touched. contact_email is the address the list showed: one on the product's
-- own domain first, else the first one found.
insert into public.outreach (campaign_id, product_id, contact_email, status, notes)
select c.id, p.id,
  (select ct.value from public.contacts ct
   where ct.product_id = p.id and ct.kind = 'email'
   order by (ct.value like '%@' || split_part(p.key, '/', 1)) desc, ct.id
   limit 1),
  p.status, p.notes
from public.products p
cross join public.campaigns c
where c.name = 'Upvera' and (p.status <> 'new' or p.notes is not null)
on conflict (campaign_id, product_id) do nothing;

-- Steps 2 and 3 go out in the step-1 thread, so their subject is step 1's (variant A).
-- [Square brackets] are filled by hand before sending.
insert into public.templates (campaign_id, name, step, subject, body)
select c.id, t.name, t.step, t.subject, t.body
from public.campaigns c
cross join (values
  (1, 'Lansman sorusu (A)', '{{product}}, two weeks after launch',
$$Hi {{first_name}},

I'm {{sender_name}}, founder of {{campaign}}. We launched on Product Hunt on Oct 22 too, so I've been trying products from this month's launches, {{product}} among them. {{note}}

I'm asking a few founders one question: two weeks on, what did launch day actually bring you? Users, feedback, or mostly inbox noise?

One line is plenty. I'll send the anonymized summary to everyone I wrote to, whether you answer or not.

{{sender_name}}$$),
  (1, 'Hafta-iki hikâyesi (B)', '{{product}}''s week-two story',
$$Hi {{first_name}},

{{sender_name}} here, I build {{campaign}}. I tried {{product}} after your launch. {{note}}

We're publishing short "after launch week" stories from founders who keep shipping once the spike is over, and I'd like {{product}} to be one of them. Nothing to buy. {{campaign}} doesn't sell visibility on any plan.

Want me to send the 3 questions? Answer whenever suits you.

{{sender_name}}
upvera.co$$),
  (2, 'Takip: ilk bulgu', '{{product}}, two weeks after launch',
$$Hi {{first_name}},

Following up once. [N] founders from this month's launches have answered so far. The most common answer: [real finding, e.g. "plenty of signups, very few came back in week two"].

Does that match your launch? A line is enough. If it's not for you, just reply "no" and I won't write again.

{{sender_name}}$$),
  (3, 'Son temas: özetin linki', '{{product}}, two weeks after launch',
$$Hi {{first_name}},

As promised, here's the anonymized summary of what this month's founders said about the weeks after launch: [summary link]

No reply needed. Good luck with {{product}}.

{{sender_name}}$$)
) as t (step, name, subject, body)
where c.name = 'Upvera'
  and not exists (select 1 from public.templates x where x.campaign_id = c.id);
