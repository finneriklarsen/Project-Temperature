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
  survey text not null default '',
  status text not null default 'Not started' check (status in ('Not started','In progress','Completed')),
  created_at timestamptz not null default now()
);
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
