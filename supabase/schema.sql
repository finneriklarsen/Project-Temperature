-- MPT Assurance: Supabase schema. Run in Supabase -> SQL Editor, then run seed.sql.

-- Profiles (one per auth user) ------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  full_name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users cannot make themselves admin; only an existing admin can.
create or replace function public.guard_admin_flag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_admin is distinct from old.is_admin and not public.is_admin() then
    raise exception 'Only admins can change admin access';
  end if;
  return new;
end $$;
drop trigger if exists guard_admin_flag on public.profiles;
create trigger guard_admin_flag before update on public.profiles
  for each row execute function public.guard_admin_flag();

alter table public.profiles enable row level security;
drop policy if exists "read own or admin" on public.profiles;
create policy "read own or admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "update own or admin" on public.profiles;
create policy "update own or admin" on public.profiles for update using (id = auth.uid() or public.is_admin());

-- Questionnaires ("Previous questionnaires") ---------------------------------
create table if not exists public.questionnaires (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  owner_email text,
  name text not null,
  survey_type text not null check (survey_type in ('e2e','phase','focus')),
  phases text[] not null default '{}',
  domains int[] not null default '{}',
  answers jsonb not null default '{}',
  remarks jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists questionnaires_user_idx on public.questionnaires (user_id, updated_at desc);

alter table public.questionnaires enable row level security;
drop policy if exists "owner read" on public.questionnaires;
create policy "owner read" on public.questionnaires for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "owner insert" on public.questionnaires;
create policy "owner insert" on public.questionnaires for insert with check (user_id = auth.uid());
drop policy if exists "owner update" on public.questionnaires;
create policy "owner update" on public.questionnaires for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "owner delete" on public.questionnaires;
create policy "owner delete" on public.questionnaires for delete using (user_id = auth.uid());

-- Live app settings (edited from the hidden admin panel) ---------------------
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
drop policy if exists "anyone reads config" on public.app_config;
create policy "anyone reads config" on public.app_config for select using (true);
drop policy if exists "admins write config" on public.app_config;
create policy "admins write config" on public.app_config for all using (public.is_admin()) with check (public.is_admin());

-- Question bank (editable live by admins) ------------------------------------
create table if not exists public.questions (
  id int primary key,
  ph text not null,
  ar text not null,
  sub text not null,
  d text not null,
  q text not null,
  active boolean not null default true
);
alter table public.questions enable row level security;
drop policy if exists "anyone reads questions" on public.questions;
create policy "anyone reads questions" on public.questions for select using (true);
drop policy if exists "admins write questions" on public.questions;
create policy "admins write questions" on public.questions for all using (public.is_admin()) with check (public.is_admin());

-- Realtime: push admin changes to every open app and website instantly.
do $$ begin
  alter publication supabase_realtime add table public.app_config;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.questions;
exception when duplicate_object then null; end $$;

-- Unique names and locking (added later; safe to re-run) ---------------------
alter table public.questionnaires add column if not exists locked boolean not null default false;
alter table public.questionnaires add column if not exists locked_at timestamptz;

-- No two questionnaires of one user may share a name (ignoring case and repeated spaces).
create unique index if not exists questionnaires_user_name_uniq
  on public.questionnaires (user_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));

-- A locked questionnaire cannot be changed or deleted, except by an admin (who can unlock it).
create or replace function public.guard_locked_questionnaire() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.locked and not public.is_admin() then
    raise exception 'This questionnaire is locked and can no longer be changed';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists guard_locked_questionnaire on public.questionnaires;
create trigger guard_locked_questionnaire before update or delete on public.questionnaires
  for each row execute function public.guard_locked_questionnaire();

drop policy if exists "admin update" on public.questionnaires;
create policy "admin update" on public.questionnaires for update using (public.is_admin());

-- PowerPoint: remember whether the user asked for a presentation when the questionnaire is complete.
alter table public.questionnaires add column if not exists deck boolean not null default false;

-- AI-written recommendations ------------------------------------------------
-- The latest AI recommendations for a questionnaire, saved so they are not regenerated
-- every time (shape: { sig, model, at, items: [{ key, finding, actions: [{ action, owner, timing }] }] }).
alter table public.questionnaires add column if not exists ai_recs jsonb;

-- One row per call to the "recommend" Edge Function, for the per-user daily limit.
create table if not exists public.ai_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  items int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_requests_user_idx on public.ai_requests (user_id, created_at desc);
alter table public.ai_requests enable row level security;
drop policy if exists "admins read ai requests" on public.ai_requests;
create policy "admins read ai requests" on public.ai_requests for select using (public.is_admin());

-- Employee records: admins only, for reading as well as changing --------------
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (first_name <> ''),
  last_name text not null check (last_name <> ''),
  email text not null unique check (email = lower(email)),
  team text not null default '',
  department text not null default '',
  region text not null default '',
  sub_region text not null default '',
  created_at timestamptz not null default now()
);
-- Status per assigned survey, e.g. {"project":"In progress","readiness":"Completed"}. A survey that is not assigned is left out.
-- Databases from before Dec 29, 2026 had one survey and one status per person (columns survey and status): these are
-- carried over once, when the new column is added. The old columns stay, unused, as a backup.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'employees' and column_name = 'surveys') then
    alter table public.employees add column surveys jsonb not null default '{}'
      check (jsonb_typeof(surveys) = 'object'
        and surveys - array['project','stakeholder','change_impact','readiness'] = '{}'::jsonb
        and not jsonb_path_exists(surveys, '$.* ? (@ != "Not started" && @ != "In progress" && @ != "Completed")'));
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'employees' and column_name = 'survey') then
      update public.employees set surveys = jsonb_build_object(case survey when 'Project Survey' then 'project' when 'Stakeholder Survey' then 'stakeholder'
        when 'Change Impact Survey' then 'change_impact' else 'readiness' end, status)
        where survey in ('Project Survey','Stakeholder Survey','Change Impact Survey','Business Readiness Survey');
    end if;
  end if;
end $$;
alter table public.employees enable row level security;
drop policy if exists "admins only" on public.employees;
create policy "admins only" on public.employees for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.employees from anon;
grant select, insert, update, delete on public.employees to authenticated;

-- Table privileges ------------------------------------------------------------
-- Newer Supabase projects no longer grant table access to the API roles by default.
-- Row level security (above) still decides which rows each user can see and change.
grant usage on schema public to anon, authenticated, service_role;
grant select on public.questions, public.app_config to anon;
grant select, insert, update, delete on public.profiles, public.questionnaires, public.app_config, public.questions to authenticated;
grant select on public.ai_requests to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated;

-- Stakeholder surveys (interview guide + 9/5/1 scoring per stakeholder) -------
create table if not exists public.stakeholder_surveys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  owner_email text,
  name text not null,
  stakeholders jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists stakeholder_surveys_user_name_uniq
  on public.stakeholder_surveys (user_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));
alter table public.stakeholder_surveys enable row level security;
drop policy if exists "owner read" on public.stakeholder_surveys;
create policy "owner read" on public.stakeholder_surveys for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "owner insert" on public.stakeholder_surveys;
create policy "owner insert" on public.stakeholder_surveys for insert with check (user_id = auth.uid());
drop policy if exists "owner update" on public.stakeholder_surveys;
create policy "owner update" on public.stakeholder_surveys for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "owner delete" on public.stakeholder_surveys;
create policy "owner delete" on public.stakeholder_surveys for delete using (user_id = auth.uid());
grant select, insert, update, delete on public.stakeholder_surveys to authenticated;
grant all on public.stakeholder_surveys to service_role;

-- Anonymous AI risk profiles, one per Team + Department + Region + Sub region: admins only ----
-- No name, email, employee id or interview id is stored here. Until enough people have answered there is only a
-- response count. Written by the "risk-profile" Edge Function (service role); nobody can write them through the API.
create table if not exists public.risk_profiles (
  id uuid primary key default gen_random_uuid(),
  team text not null,
  department text not null,
  region text not null,
  sub_region text not null,
  responses int not null,
  min_responses int not null,
  level text check (level in ('High','Medium','Low')),
  summary text,
  risks jsonb not null default '[]',
  actions jsonb not null default '[]',
  gaps text not null default '',
  written_responses int,
  written_on date,
  model text,
  unique (team, department, region, sub_region),
  check (level is null or written_responses >= min_responses)
);
alter table public.risk_profiles enable row level security;
drop policy if exists "admins read" on public.risk_profiles;
create policy "admins read" on public.risk_profiles for select using (public.is_admin());
drop policy if exists "admins delete" on public.risk_profiles;
create policy "admins delete" on public.risk_profiles for delete using (public.is_admin());
revoke all on public.risk_profiles from anon, authenticated;
grant select, delete on public.risk_profiles to authenticated;
grant all on public.risk_profiles to service_role;

-- The completed interviews of one group, one per person (the latest). Only the Edge Function may call this.
create or replace function public.risk_group_interviews(p_team text, p_department text, p_region text, p_sub_region text)
returns table (first_name text, last_name text, email text, interview jsonb)
language sql stable security definer set search_path = public as $$
  select distinct on (e.id) e.first_name, e.last_name, e.email, s
  from public.employees e
  join (select jsonb_array_elements(stakeholders) s from public.stakeholder_surveys) x on lower(btrim(s->>'email')) = e.email
  where e.team = p_team and e.department = p_department and e.region = p_region and e.sub_region = p_sub_region
    and s->>'completed_at' is not null
  order by e.id, s->>'completed_at' desc
$$;
revoke all on function public.risk_group_interviews(text, text, text, text) from public, anon, authenticated;
grant execute on function public.risk_group_interviews(text, text, text, text) to service_role;

-- Interviews hold names and free text, so only the person who recorded them can read them; admins see the group results.
drop policy if exists "owner read" on public.stakeholder_surveys;
create policy "owner read" on public.stakeholder_surveys for select using (user_id = auth.uid());

-- Daily AI limits are counted per kind of request.
alter table public.ai_requests add column if not exists kind text not null default 'recommend';

-- Stakeholder Survey interview questions (editable by admins, like the question bank) --
create table if not exists public.survey_questions (
  id text primary key,
  survey text not null default 'stakeholder',
  section text not null,
  ord int not null,
  q text not null,
  active boolean not null default true
);
alter table public.survey_questions enable row level security;
drop policy if exists "signed-in read survey questions" on public.survey_questions;
create policy "signed-in read survey questions" on public.survey_questions for select to authenticated using (true);
drop policy if exists "admins write survey questions" on public.survey_questions;
create policy "admins write survey questions" on public.survey_questions for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.survey_questions to authenticated;
grant all on public.survey_questions to service_role;
do $$ begin
  alter publication supabase_realtime add table public.survey_questions;
exception when duplicate_object then null; end $$;
insert into public.survey_questions (id, survey, section, ord, q) values
  ('1', 'stakeholder', 'A. Background and context to the change initiative', 101, 'What is your understanding of the project?'),
  ('2', 'stakeholder', 'A. Background and context to the change initiative', 102, 'What benefits do you expect from the implementation of the project?'),
  ('3', 'stakeholder', 'A. Background and context to the change initiative', 103, 'What do you consider to be the biggest challenges facing your area because of the project?'),
  ('4', 'stakeholder', 'A. Background and context to the change initiative', 104, 'What are the leadership qualities or traits that will make the project vision successful?'),
  ('5', 'stakeholder', 'B. Other initiatives and projects', 201, 'What other projects or initiatives are you (or your area of the business) involved in? What is the status of these projects?'),
  ('6', 'stakeholder', 'B. Other initiatives and projects', 202, 'Are there any synergies between these other initiatives and the project?'),
  ('7', 'stakeholder', 'B. Other initiatives and projects', 203, 'Do you feel you and your area of the business have received adequate information about the project? If not, what would you like to know and from whom?'),
  ('8', 'stakeholder', 'B. Other initiatives and projects', 204, 'What do you see as your role in making the changes associated with the project happen?'),
  ('9', 'stakeholder', 'B. Other initiatives and projects', 205, 'What are your (or your area of the business'') major concerns for the project?'),
  ('10', 'stakeholder', 'B. Other initiatives and projects', 206, 'What are the barriers or "show stoppers" the project is likely to encounter?'),
  ('11', 'stakeholder', 'C. Managing change', 301, 'If you could change three things about the way the company normally approaches change, what would they be?'),
  ('12', 'stakeholder', 'C. Managing change', 302, 'What three things would you consider the company does well in terms of managing change? Which should be maintained at all costs?'),
  ('13', 'stakeholder', 'C. Managing change', 303, 'What are the key messages about the project that need to be given to the company employees?'),
  ('14', 'stakeholder', 'C. Managing change', 304, 'What are the most effective methods for getting the project key messages across to the company employees?'),
  ('other', 'stakeholder', 'D. Any other questions or comments?', 401, 'Any other questions or comments?')
on conflict (id) do nothing;

-- Change Impact Survey: impact on People, Process, Technology and Policy, plus readiness, per person interviewed --
create table if not exists public.change_impact_surveys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  owner_email text,
  name text not null,
  respondents jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists change_impact_surveys_user_name_uniq
  on public.change_impact_surveys (user_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));
alter table public.change_impact_surveys enable row level security;
-- As with stakeholder interviews, only the person who recorded them can read them; admins see the group results.
drop policy if exists "owner only" on public.change_impact_surveys;
create policy "owner only" on public.change_impact_surveys for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.change_impact_surveys from anon;
grant select, insert, update, delete on public.change_impact_surveys to authenticated;
grant all on public.change_impact_surveys to service_role;

-- Each survey has its own risk profiles.
alter table public.risk_profiles add column if not exists survey text not null default 'stakeholder' check (survey in ('stakeholder','change_impact'));
alter table public.risk_profiles drop constraint if exists risk_profiles_team_department_region_sub_region_key;
create unique index if not exists risk_profiles_survey_group_uniq on public.risk_profiles (survey, team, department, region, sub_region);

-- Replaces the four-argument version above: the completed interviews of one group in one survey, one per person (the latest).
drop function if exists public.risk_group_interviews(text, text, text, text);
create or replace function public.risk_group_interviews(p_team text, p_department text, p_region text, p_sub_region text, p_survey text default 'stakeholder')
returns table (first_name text, last_name text, email text, interview jsonb)
language sql stable security definer set search_path = public as $$
  select distinct on (e.id) e.first_name, e.last_name, e.email, s
  from public.employees e
  join (
    select jsonb_array_elements(stakeholders) s from public.stakeholder_surveys where p_survey = 'stakeholder'
    union all
    select jsonb_array_elements(respondents) from public.change_impact_surveys where p_survey = 'change_impact'
  ) x on lower(btrim(s->>'email')) = e.email
  where e.team = p_team and e.department = p_department and e.region = p_region and e.sub_region = p_sub_region
    and s->>'completed_at' is not null
  order by e.id, s->>'completed_at' desc
$$;
revoke all on function public.risk_group_interviews(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.risk_group_interviews(text, text, text, text, text) to service_role;

-- The Change Impact Survey's own question bank.
insert into public.survey_questions (id, survey, section, ord, q) values
  ('ci-1', 'change_impact', 'People', 101, 'Who are the impacted stakeholders of this change initiative? (i.e. business functions, roles, etc.)'),
  ('ci-2', 'change_impact', 'People', 102, 'Will the change impact any unionized job positions?'),
  ('ci-3', 'change_impact', 'People', 103, 'Will the change eliminate jobs?'),
  ('ci-4', 'change_impact', 'People', 104, 'Will the change create new jobs?'),
  ('ci-5', 'change_impact', 'People', 105, 'Will there be a migration of work from one area or role to another area or role?'),
  ('ci-6', 'change_impact', 'People', 106, 'Will job functions vary significantly across locations?'),
  ('ci-7', 'change_impact', 'People', 107, 'How will roles and responsibilities change for an employee''s job function?'),
  ('ci-8', 'change_impact', 'People', 108, 'Will this project affect executive leadership relationships (e.g. do they sit on boards, etc.)?'),
  ('ci-9', 'change_impact', 'People', 109, 'Is there a lack of leadership alignment?'),
  ('ci-10', 'change_impact', 'People', 110, 'How will management change, if any change?'),
  ('ci-11', 'change_impact', 'People', 111, 'How will the impacted stakeholders be expected to behave differently?'),
  ('ci-12', 'change_impact', 'People', 112, 'What behaviors need to change to enable success?'),
  ('ci-13', 'change_impact', 'People', 113, 'What new skills and knowledge are required for the future state?'),
  ('ci-14', 'change_impact', 'People', 114, 'What are the changes to skill and knowledge requirements?'),
  ('ci-15', 'change_impact', 'People', 115, 'Will a different behavior/mind-set be required to perform work after the change is implemented?'),
  ('ci-16', 'change_impact', 'People', 116, 'Are there cultural barriers to changing?'),
  ('ci-17', 'change_impact', 'People', 117, 'What are the changes to reporting structure and relationships, if any?'),
  ('ci-18', 'change_impact', 'People', 118, 'Will there be structural changes to the impacted business groups? (i.e. accountability, number of employees, etc.)'),
  ('ci-19', 'change_impact', 'People', 119, 'How will the change affect any customers, i.e. banks, etc.?'),
  ('ci-20', 'change_impact', 'People', 120, 'How will the change affect vendors, if any?'),
  ('ci-21', 'change_impact', 'Process', 201, 'How will current processes change, i.e. business, IT processes?'),
  ('ci-22', 'change_impact', 'Process', 202, 'How will new processes be established and formalized?'),
  ('ci-23', 'change_impact', 'Process', 203, 'Will the change be implemented in phases that will result in processes being done in different ways for a period of time?'),
  ('ci-24', 'change_impact', 'Process', 204, 'Where does the process impact occur (e.g. changes to departments, changes to location, etc.)?'),
  ('ci-25', 'change_impact', 'Process', 205, 'Which processes will be eliminated or added?'),
  ('ci-26', 'change_impact', 'Process', 206, 'Will work that was once decentralized be centralized?'),
  ('ci-27', 'change_impact', 'Process', 207, 'For process impacts, what are the changes to timing/frequency?'),
  ('ci-28', 'change_impact', 'Process', 208, 'For process impacts, what are the changes to inputs/outputs?'),
  ('ci-29', 'change_impact', 'Process', 209, 'For process impacts, what are the changes to metrics?'),
  ('ci-30', 'change_impact', 'Process', 210, 'Will the change affect the accuracy or quality of work?'),
  ('ci-31', 'change_impact', 'Process', 211, 'Is the process step/activity becoming automated (when the step was previously manual)?'),
  ('ci-32', 'change_impact', 'Process', 212, 'Is the process step/activity becoming manual (when the step was previously automated)?'),
  ('ci-33', 'change_impact', 'Process', 213, 'Are there any changes to who performs specific processes or process steps from where they are currently performed?'),
  ('ci-34', 'change_impact', 'Technology', 301, 'How are tools/systems impacted?'),
  ('ci-35', 'change_impact', 'Technology', 302, 'How will impacted people access information differently?'),
  ('ci-36', 'change_impact', 'Technology', 303, 'How will end-user tools be impacted?'),
  ('ci-37', 'change_impact', 'Technology', 304, 'Is there a need to acquire any new technology?'),
  ('ci-38', 'change_impact', 'Technology', 305, 'How will new tools/systems be handled?'),
  ('ci-39', 'change_impact', 'Technology', 306, 'Will the new technology trigger a need for changes and/or interactions to other systems?'),
  ('ci-40', 'change_impact', 'Technology', 307, 'How will the new technology impact IT support teams?'),
  ('ci-41', 'change_impact', 'Technology', 308, 'How will the new technology impact IT business users?'),
  ('ci-42', 'change_impact', 'Technology', 309, 'How will old tools/systems be retired?'),
  ('ci-43', 'change_impact', 'Technology', 310, 'Will existing tools/systems be used differently?'),
  ('ci-44', 'change_impact', 'Policy', 401, 'What updates are required to existing policies?'),
  ('ci-45', 'change_impact', 'Policy', 402, 'Will the change require a creation of new policy?'),
  ('ci-46', 'change_impact', 'Policy', 403, 'Will the change impact compliance with any government or regulatory requirements?'),
  ('ci-47', 'change_impact', 'Policy', 404, 'What rules will change in order to guide decisions and behaviors?'),
  ('ci-48', 'change_impact', 'Policy', 405, 'What procedures will change for completing tasks and processes?'),
  ('ci-49', 'change_impact', 'Policy', 406, 'How will non-compliance of policy be handled?')
on conflict (id) do nothing;

-- Business Readiness Survey: Yes / Partly / No answers per question on how ready each area is to start using the solution --
create table if not exists public.business_readiness_surveys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  owner_email text,
  name text not null,
  respondents jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists business_readiness_surveys_user_name_uniq
  on public.business_readiness_surveys (user_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));
alter table public.business_readiness_surveys enable row level security;
-- As with the other surveys, only the person who recorded the interviews can read them; admins see the group results.
drop policy if exists "owner only" on public.business_readiness_surveys;
create policy "owner only" on public.business_readiness_surveys for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.business_readiness_surveys from anon;
grant select, insert, update, delete on public.business_readiness_surveys to authenticated;
grant all on public.business_readiness_surveys to service_role;

alter table public.risk_profiles drop constraint if exists risk_profiles_survey_check;
alter table public.risk_profiles add constraint risk_profiles_survey_check check (survey in ('stakeholder','change_impact','readiness'));

-- Replaces the version above: the same, with the Business Readiness Survey added.
create or replace function public.risk_group_interviews(p_team text, p_department text, p_region text, p_sub_region text, p_survey text default 'stakeholder')
returns table (first_name text, last_name text, email text, interview jsonb)
language sql stable security definer set search_path = public as $$
  select distinct on (e.id) e.first_name, e.last_name, e.email, s
  from public.employees e
  join (
    select jsonb_array_elements(stakeholders) s from public.stakeholder_surveys where p_survey = 'stakeholder'
    union all
    select jsonb_array_elements(respondents) from public.change_impact_surveys where p_survey = 'change_impact'
    union all
    select jsonb_array_elements(respondents) from public.business_readiness_surveys where p_survey = 'readiness'
  ) x on lower(btrim(s->>'email')) = e.email
  where e.team = p_team and e.department = p_department and e.region = p_region and e.sub_region = p_sub_region
    and s->>'completed_at' is not null
  order by e.id, s->>'completed_at' desc
$$;
revoke all on function public.risk_group_interviews(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.risk_group_interviews(text, text, text, text, text) to service_role;

-- Its question bank. rules (null for the other surveys): managers, must, open, from, step; see src/lib/readinessQuestions.ts.
alter table public.survey_questions add column if not exists rules jsonb;
insert into public.survey_questions (id, survey, section, ord, q, rules) values
  ('br-1', 'readiness', 'A. Purpose and benefits', 101, 'Do you understand why the project is happening and what it aims to achieve?', '{"from": "High Level Design", "step": "Explain the vision and the case for change to this group in their own terms."}'),
  ('br-2', 'readiness', 'A. Purpose and benefits', 102, 'Do you know how the change will benefit your area?', '{"must": true, "from": "High Level Design", "step": "Share the expected benefits for this area and when they should appear."}'),
  ('br-3', 'readiness', 'A. Purpose and benefits', 103, 'Has a senior leader in your area taken responsibility for the benefits expected there?', '{"managers": true, "from": "High Level Design", "step": "Name a senior owner for the benefits in this area."}'),
  ('br-4', 'readiness', 'A. Purpose and benefits', 104, 'Are the benefit targets for your area realistic?', '{"managers": true, "from": "High Level Design", "step": "Review the targets with the area and agree changes."}'),
  ('br-5', 'readiness', 'B. Leadership and communication', 201, 'Do the leaders in your area actively support the change?', '{"must": true, "from": "High Level Design", "step": "Agree with the leaders what they will do and say to support the change."}'),
  ('br-6', 'readiness', 'B. Leadership and communication', 202, 'Do you get enough information about the project to prepare for the change?', '{"from": "High Level Design", "step": "Ask what is missing and update the communication plan."}'),
  ('br-7', 'readiness', 'B. Leadership and communication', 203, 'Do you know who to ask if you have questions about the change?', '{"must": true, "from": "High Level Design", "step": "Name one contact person for this area."}'),
  ('br-8', 'readiness', 'B. Leadership and communication', 204, 'Do you feel that your questions and concerns about the change are taken seriously?', '{"from": "High Level Design", "step": "Hold a session to collect concerns, then report back what was done."}'),
  ('br-9', 'readiness', 'B. Leadership and communication', 205, 'Does your area take part in a regular meeting that tracks how ready the business is?', '{"managers": true, "from": "High Level Design", "step": "Invite this area to the business readiness meeting."}'),
  ('br-10', 'readiness', 'C. Change impact and roles', 301, 'Do you know what will change in your daily work?', '{"must": true, "from": "Detailed Design", "step": "Walk through the change impacts role by role."}'),
  ('br-11', 'readiness', 'C. Change impact and roles', 302, 'Is your own role after go-live clear to you?', '{"must": true, "from": "Build", "step": "Confirm the role and responsibilities with each person."}'),
  ('br-12', 'readiness', 'C. Change impact and roles', 303, 'Is there an agreed plan to handle the changes that affect your team?', '{"managers": true, "must": true, "from": "Detailed Design", "step": "Agree an action plan for the main impacts on this team."}'),
  ('br-13', 'readiness', 'C. Change impact and roles', 304, 'Will your area have enough people with the right skills after go-live?', '{"managers": true, "must": true, "from": "Detailed Design", "step": "Compare the skills needed with those in place and close the gaps."}'),
  ('br-14', 'readiness', 'C. Change impact and roles', 305, 'Have people who move to a new role or team been told when this happens and on what terms?', '{"managers": true, "must": true, "from": "Implement", "step": "Share the transition plan and terms with the people who move."}'),
  ('br-15', 'readiness', 'C. Change impact and roles', 306, 'Have the required consultations with employees and trade unions been completed?', '{"managers": true, "must": true, "from": "Build", "step": "Confirm with Human Resources which consultations are still open."}'),
  ('br-16', 'readiness', 'D. Processes and procedures', 401, 'Are the new processes that you will work with clear to you?', '{"must": true, "from": "Build", "step": "Show the new processes with examples from this area."}'),
  ('br-17', 'readiness', 'D. Processes and procedures', 402, 'Do the new processes cover all the situations your area deals with, including exceptions?', '{"managers": true, "from": "Detailed Design", "step": "List the missing situations and agree how to handle each one."}'),
  ('br-18', 'readiness', 'D. Processes and procedures', 403, 'Does each new process in your area have a named owner?', '{"managers": true, "from": "High Level Design", "step": "Name an owner for each process in this area."}'),
  ('br-19', 'readiness', 'D. Processes and procedures', 404, 'Can you easily find the new procedures for your work?', '{"must": true, "from": "Test", "step": "Publish the procedures in one place and tell people where."}'),
  ('br-20', 'readiness', 'D. Processes and procedures', 405, 'Are the new procedures easy to follow?', '{"from": "Test", "step": "Test the procedures with users and simplify them."}'),
  ('br-21', 'readiness', 'D. Processes and procedures', 406, 'Has your area approved the new procedures?', '{"managers": true, "from": "Test", "step": "Get the open procedures reviewed and approved by this area."}'),
  ('br-22', 'readiness', 'E. Training and skills', 501, 'Have you been told when and how you will be trained?', '{"must": true, "from": "Build", "step": "Send the training plan to everyone in this area."}'),
  ('br-23', 'readiness', 'E. Training and skills', 502, 'Does your team get enough time away from daily work for training and other project tasks?', '{"managers": true, "from": "Build", "step": "Agree cover or lighter workloads for the training period."}'),
  ('br-24', 'readiness', 'E. Training and skills', 503, 'Have you completed the training for your role?', '{"must": true, "from": "Implement", "step": "Book the missing people on the next session."}'),
  ('br-25', 'readiness', 'E. Training and skills', 504, 'Did the training cover the tasks you will do after go-live?', '{"must": true, "from": "Implement", "step": "Collect the missing tasks and update the training material."}'),
  ('br-26', 'readiness', 'E. Training and skills', 505, 'Do you feel confident that you can do your work in the new system?', '{"must": true, "from": "Implement", "step": "Offer extra practice, starting with the least confident people."}'),
  ('br-27', 'readiness', 'F. Systems, access, data and reports', 601, 'Do you know which tools you will stop using and what will replace them?', '{"from": "Build", "step": "Share a list of old tools and their replacements."}'),
  ('br-28', 'readiness', 'F. Systems, access, data and reports', 602, 'Have you received the access to the new system that you need for your role?', '{"must": true, "from": "Implement", "step": "Compare access with roles and fix what is missing."}'),
  ('br-29', 'readiness', 'F. Systems, access, data and reports', 603, 'Have the access rights for your team been checked and approved?', '{"managers": true, "from": "Implement", "step": "Review the access list for this team and approve it."}'),
  ('br-30', 'readiness', 'F. Systems, access, data and reports', 604, 'Has your area checked that its own data is correct in the new system?', '{"managers": true, "must": true, "from": "Test", "step": "Plan a data check with this area and fix the errors found."}'),
  ('br-31', 'readiness', 'F. Systems, access, data and reports', 605, 'Will your area have the reports it needs from the first day?', '{"managers": true, "must": true, "from": "Test", "step": "List the reports needed on day one and close the gaps."}'),
  ('br-32', 'readiness', 'G. Testing by the business', 701, 'Have people from your area tested the new solution with real-life situations?', '{"managers": true, "must": true, "from": "Test", "step": "Schedule testing with users from this area."}'),
  ('br-33', 'readiness', 'G. Testing by the business', 702, 'Does the new solution do what your area needs?', '{"managers": true, "must": true, "from": "Test", "step": "List what is missing and decide what must be ready for go-live."}'),
  ('br-34', 'readiness', 'G. Testing by the business', 703, 'Have the problems that matter most to your area been fixed, or is there an agreed workaround?', '{"managers": true, "must": true, "from": "Implement", "step": "Agree a fix or workaround, and a date, for each open problem."}'),
  ('br-35', 'readiness', 'H. Go-live and business continuity', 801, 'Do you know when your area goes live and what you have to do before then?', '{"must": true, "from": "Test", "step": "Send each person the go-live date and a short task list."}'),
  ('br-36', 'readiness', 'H. Go-live and business continuity', 802, 'Has your area agreed its tasks for the switch to the new system?', '{"managers": true, "from": "Build", "step": "Go through the cutover plan with this area and confirm its tasks."}'),
  ('br-37', 'readiness', 'H. Go-live and business continuity', 803, 'Can your area keep serving its customers during the switch to the new system?', '{"managers": true, "must": true, "from": "Test", "step": "Plan cover, extra stock or earlier processing for the switch."}'),
  ('br-38', 'readiness', 'H. Go-live and business continuity', 804, 'Do you know how to continue your work if the new system is not available?', '{"must": true, "from": "Test", "step": "Explain and practice the backup procedure."}'),
  ('br-39', 'readiness', 'H. Go-live and business continuity', 805, 'Does your area agree with the criteria for deciding whether to go live?', '{"managers": true, "from": "Test", "step": "Review the go/no-go criteria with this area."}'),
  ('br-40', 'readiness', 'I. Support after go-live', 901, 'Do you know where to get help after go-live?', '{"must": true, "from": "Test", "step": "Share the help desk details and the names of the key users."}'),
  ('br-41', 'readiness', 'I. Support after go-live', 902, 'Are there enough trained key users in your area?', '{"managers": true, "must": true, "from": "Test", "step": "Name and train more key users."}'),
  ('br-42', 'readiness', 'I. Support after go-live', 903, 'Is it clear how problems in your area will be solved in the first weeks after go-live?', '{"managers": true, "must": true, "from": "Test", "step": "Explain how problems are reported, prioritized and solved."}'),
  ('br-43', 'readiness', 'I. Support after go-live', 904, 'Can you get extra training after go-live if you need it?', '{"from": "Implement", "step": "Plan refresher training and tell people how to join."}'),
  ('br-overall', 'readiness', 'J. Overall and open questions', 1001, 'Overall, do you think your area is ready to go live?', '{"must": true, "from": "Test", "step": "Compare this with the calculated result. If they differ a lot, talk to the group."}'),
  ('br-open-1', 'readiness', 'J. Overall and open questions', 1002, 'What is the most important thing that still has to happen before your area can go live?', '{"must": true, "open": true, "from": "Test"}'),
  ('br-open-2', 'readiness', 'J. Overall and open questions', 1003, 'What worries you most about the go-live?', '{"open": true, "from": "High Level Design"}'),
  ('br-open-3', 'readiness', 'J. Overall and open questions', 1004, 'Is there anything else you want to tell the project team?', '{"open": true, "from": "High Level Design"}')
on conflict (id) do nothing;
