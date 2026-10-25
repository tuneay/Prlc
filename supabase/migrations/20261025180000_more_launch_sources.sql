-- More places startups launch or show up (see research_notes/sources.md): HN "Who is hiring?" threads,
-- TinyLaunch, Fazier, DevHunt and the Antler portfolio.
alter table public.launches drop constraint launches_source_check;
alter table public.launches add constraint launches_source_check
  check (source in ('producthunt', 'showhn', 'yc', 'hnhiring', 'tinylaunch', 'fazier', 'devhunt', 'antler'));
