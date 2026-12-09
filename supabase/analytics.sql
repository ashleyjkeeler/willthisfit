-- WillThisFit first-party analytics (added in v1.6.0).
-- Run this once in Supabase → SQL editor. It is safe to run again.
--
-- What is stored: one row per event (page view, size check, sign-in…), with the page path,
-- the referring site's host name, any utm_ tags, a two-letter country and a device class.
-- No cookies, no IP addresses, no user agents, no account IDs. "visitor" is a hash of
-- (date + IP + browser) made with a secret salt, so the same person counts once per day
-- but cannot be followed from one day to the next, and the hash cannot be reversed.
-- Access model as schema.sql: RLS on, no policies, only the server's secret key can read.

create table if not exists public.events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  day date not null default (now() at time zone 'utc')::date,
  name text not null check (name in ('view','convert','measure','signin','contribute','wardrobe_add','guide_view','guide_cta','embed_view')),
  path text check (char_length(path) <= 200),
  label text check (char_length(label) <= 80),        -- e.g. the brand page slug
  ref_host text check (char_length(ref_host) <= 100), -- referring site, host only
  utm_source text check (char_length(utm_source) <= 60),
  utm_medium text check (char_length(utm_medium) <= 60),
  utm_campaign text check (char_length(utm_campaign) <= 60),
  country text check (char_length(country) = 2),
  device text check (device in ('mobile','tablet','desktop')),
  visitor text not null check (char_length(visitor) = 16)
);
create index if not exists events_day_idx on public.events(day, name);

alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant insert, select on public.events to service_role;
grant usage, select on sequence public.events_id_seq to service_role;

-- One call returns everything the Stats page shows, aggregated in the database.
create or replace function public.analytics_summary(days int default 30)
returns jsonb language sql stable security invoker as $$
with
  ev as (
    select * from public.events
    where day > (now() at time zone 'utc')::date - least(greatest(days, 1), 365)
  ),
  -- Where each visitor came from on each day: their first event that day with a source.
  firsts as (
    select distinct on (day, visitor) day, visitor,
      coalesce(utm_source, ref_host, '(direct)') as source,
      coalesce(utm_campaign, '') as campaign
    from ev where name in ('view','guide_view','embed_view')
    order by day, visitor, created_at
  ),
  acts as (
    select day, visitor,
      bool_or(name in ('convert','measure')) as checked,
      bool_or(name = 'signin') as signed_in,
      bool_or(name = 'wardrobe_add') as added
    from ev group by day, visitor
  )
select jsonb_build_object(
  'days', least(greatest(days, 1), 365),
  'daily', coalesce((select jsonb_agg(d order by d.day) from (
      select day,
        count(*) filter (where name in ('view','guide_view','embed_view')) as views,
        count(distinct visitor) as visitors,
        count(*) filter (where name in ('convert','measure')) as checks,
        count(*) filter (where name = 'guide_view') as guide_views,
        count(*) filter (where name = 'embed_view') as embed_views,
        count(*) filter (where name = 'signin') as signins,
        count(*) filter (where name = 'wardrobe_add') as wardrobe_adds
      from ev group by day) d), '[]'::jsonb),
  'events', coalesce((select jsonb_agg(e order by e.count desc) from (
      select name, count(*) as count, count(distinct visitor) as visitors from ev group by name) e), '[]'::jsonb),
  'sources', coalesce((select jsonb_agg(s order by s.visitors desc) from (
      select f.source, f.campaign,
        count(*) as visitors,
        count(*) filter (where a.checked) as checked,
        count(*) filter (where a.signed_in) as signed_in,
        count(*) filter (where a.added) as added
      from firsts f join acts a using (day, visitor)
      group by f.source, f.campaign) s), '[]'::jsonb),
  'pages', coalesce((select jsonb_agg(p order by p.views desc) from (
      select coalesce(path, '/') as path, count(*) as views, count(distinct visitor) as visitors
      from ev where name in ('view','guide_view','embed_view')
      group by coalesce(path, '/') order by count(*) desc limit 200) p), '[]'::jsonb),
  'countries', coalesce((select jsonb_agg(c order by c.visitors desc) from (
      select coalesce(country, '??') as country, count(distinct (day, visitor)) as visitors
      from ev group by coalesce(country, '??')) c), '[]'::jsonb),
  'devices', coalesce((select jsonb_agg(v order by v.visitors desc) from (
      select coalesce(device, 'unknown') as device, count(distinct (day, visitor)) as visitors
      from ev group by coalesce(device, 'unknown')) v), '[]'::jsonb),
  'accounts', jsonb_build_object(
      'users', (select count(*) from public.users),
      'leaderboard_opt_in', (select count(*) from public.users where leaderboard_opt_in),
      'contributors', (select count(distinct user_id) from public.wardrobe_items),
      'wardrobe_items', (select count(*) from public.wardrobe_items),
      'new_users_in_period', (select count(*) from public.users
                              where created_at >= now() - make_interval(days => least(greatest(days, 1), 365))))
);
$$;
revoke all on function public.analytics_summary(int) from public, anon, authenticated;
grant execute on function public.analytics_summary(int) to service_role;

-- Give yourself access to the Stats page (willthisfit.me/stats). Sign in on the site once
-- first so your row exists, then put the Google email you sign in with here and run it:
-- update public.users set is_reviewer = true where email = 'you@example.com';
