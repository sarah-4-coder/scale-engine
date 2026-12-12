-- Payment issue handling:
--   * A creator's "Yes, received" is final. "No" can later become "Yes", never the other way.
--   * "No" alerts admins and the brand/agency workspace.
--   * Admins resolve issues from one page: remind the brand, record a payment, move a deadline,
--     or close a report. Every action is kept in an audit log.

alter table creator_security.creator_payment_reports
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid,
  add column if not exists resolution_note text check (resolution_note is null or length(resolution_note) <= 500);

create table if not exists creator_security.payment_admin_actions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  application_id uuid references public.campaign_influencers(id) on delete set null,
  action text not null check (action in ('reminded_brand', 'recorded_paid', 'extended_deadline', 'resolved_report', 'creator_confirmed')),
  note text check (note is null or length(note) <= 500),
  actor uuid,
  created_at timestamptz not null default now()
);
create index if not exists payment_admin_actions_created on creator_security.payment_admin_actions (created_at desc);
alter table creator_security.payment_admin_actions enable row level security;
revoke all on creator_security.payment_admin_actions from public, anon, authenticated;

create or replace function creator_security.require_finance_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Finance administration required' using errcode = '42501';
  end if;
end $$;
revoke all on function creator_security.require_finance_admin() from public, anon, authenticated;

-- Creator answer
create or replace function public.report_creator_payment(application uuid, received boolean, note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare
  a public.campaign_influencers%rowtype;
  c public.campaigns%rowtype;
  creator_name text;
  previous creator_security.creator_payment_reports%rowtype;
begin
  select app.* into a from public.campaign_influencers app
    join public.influencer_profiles p on p.id = app.influencer_id
    where app.id = application and p.user_id = auth.uid() and auth.uid() is not null;
  if not found then raise exception 'Campaign application not found' using errcode = '42501'; end if;
  select * into c from public.campaigns where id = a.campaign_id;
  if c.type is distinct from 'paid' or a.status not in ('completed', 'paid')
     or (a.status <> 'paid' and (c.payment_due_date is null or c.payment_due_date >= creator_security.india_today())) then
    raise exception 'You can report payment after the payment deadline' using errcode = 'P0001';
  end if;

  select * into previous from creator_security.creator_payment_reports where application_id = application for update;
  if found and previous.received then
    raise exception 'You already confirmed this payment. Contact Dotfluence support if something is wrong.' using errcode = 'P0001';
  end if;
  if found and previous.received = received then return; end if;

  insert into creator_security.creator_payment_reports(application_id, received, note)
    values (application, received, nullif(trim(note), ''))
    on conflict (application_id) do update set received = excluded.received, note = coalesce(excluded.note, creator_payment_reports.note),
      reported_at = now(),
      resolved_at = case when excluded.received then now() else null end,
      resolved_by = case when excluded.received then auth.uid() else null end,
      resolution_note = case when excluded.received then 'Creator confirmed the payment arrived' else null end;

  select full_name into creator_name from public.influencer_profiles where id = a.influencer_id;
  if received then
    if previous.application_id is not null then
      insert into creator_security.payment_admin_actions(campaign_id, application_id, action, note, actor)
        values (c.id, application, 'creator_confirmed', 'Creator confirmed the payment arrived', auth.uid());
    end if;
    return;
  end if;

  perform creator_security.notify_admin_group('creator_payment_missing',
    coalesce(creator_name, 'A creator') || ' hasn’t received payment',
    c.name || ': the creator reports the payment hasn’t arrived.',
    jsonb_build_object('campaign_id', c.id, 'application_id', application, 'workspace_id', c.brand_id));
  perform creator_security.notice_workspace(c.brand_id, 'creator_payment_missing',
    coalesce(creator_name, 'A creator') || ' hasn’t received payment',
    c.name || ': please pay this creator through Dotfluence or contact our team.',
    jsonb_build_object('campaign_id', c.id, 'application_id', application));
end
$$;

-- Brand / agency: every action item across the workspaces this user manages.
create or replace function public.read_payment_actions(workspace uuid default null)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with ws as (
    select b.id, b.company_name from public.brand_profiles b
    where (workspace is null or b.id = workspace) and creator_security.manages_campaign_workspace(b.id)
  ),
  unpaid as (
    select ws.id as workspace_id, ws.company_name as workspace_name, c.id as campaign_id, c.name as campaign_name,
      c.payment_due_date, a.id as application_id,
      coalesce(a.final_payout, c.base_payout)
        + round(coalesce(a.final_payout, c.base_payout) * coalesce(c.platform_fee_percent, 0) / 100.0) as amount
    from ws join public.campaigns c on c.brand_id = ws.id
    join public.campaign_influencers a on a.campaign_id = c.id
    where c.type = 'paid' and c.status <> 'archived' and c.payment_due_date is not null and a.status = 'completed'
      and not creator_security.application_paid_by_brand(a.id)
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(x order by x.severity, x.payment_due_date) from (
        select case when u.payment_due_date < creator_security.india_today() then 1 else 3 end as severity,
          case when u.payment_due_date < creator_security.india_today() then 'overdue' else 'due_soon' end as kind,
          u.workspace_id, u.workspace_name, u.campaign_id, u.campaign_name, u.payment_due_date,
          count(*)::integer as creators, sum(u.amount)::bigint as amount, null::text as creator_name
        from unpaid u
        where u.payment_due_date <= creator_security.india_today() + 7
        group by u.workspace_id, u.workspace_name, u.campaign_id, u.campaign_name, u.payment_due_date
        union all
        select 2, 'creator_not_paid', ws.id, ws.company_name, c.id, c.name, c.payment_due_date, 1, null, p.full_name
        from creator_security.creator_payment_reports r
        join public.campaign_influencers a on a.id = r.application_id
        join public.campaigns c on c.id = a.campaign_id
        join ws on ws.id = c.brand_id
        join public.influencer_profiles p on p.id = a.influencer_id
        where not r.received and r.resolved_at is null
      ) x), '[]'::jsonb),
    'blocked', exists (select 1 from unpaid u where u.payment_due_date < creator_security.india_today())
  )
$$;
revoke all on function public.read_payment_actions(uuid) from public, anon, authenticated;
grant execute on function public.read_payment_actions(uuid) to authenticated;

drop function if exists public.read_workspace_payment_status(uuid);

-- Admin: everything needing attention, with creator detail and recent history.
create or replace function public.read_admin_payment_issues()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform creator_security.require_finance_admin();
  return jsonb_build_object(
    'campaigns', coalesce((
      select jsonb_agg(row order by row.payment_due_date) from (
        select c.id as campaign_id, c.name as campaign_name, c.payment_due_date, c.brand_id as workspace_id,
          b.company_name as workspace_name, ag.agency_name,
          c.payment_due_date < creator_security.india_today() as overdue,
          (select max(l.created_at) from creator_security.payment_admin_actions l
             where l.campaign_id = c.id and l.action = 'reminded_brand') as last_reminded_at,
          jsonb_agg(jsonb_build_object('application_id', a.id, 'creator_name', p.full_name,
            'instagram_handle', p.instagram_handle,
            'gross', coalesce(a.final_payout, c.base_payout),
            'fee', round(coalesce(a.final_payout, c.base_payout) * coalesce(c.platform_fee_percent, 0) / 100.0),
            'reported_not_received', exists (select 1 from creator_security.creator_payment_reports r
               where r.application_id = a.id and not r.received and r.resolved_at is null))
            order by p.full_name) as creators
        from public.campaigns c
        join public.brand_profiles b on b.id = c.brand_id
        left join public.agency_profiles ag on ag.id = b.agency_id
        join public.campaign_influencers a on a.campaign_id = c.id
        join public.influencer_profiles p on p.id = a.influencer_id
        where c.type = 'paid' and c.status <> 'archived' and c.payment_due_date is not null
          and c.payment_due_date <= creator_security.india_today() + 7
          and a.status = 'completed' and not creator_security.application_paid_by_brand(a.id)
        group by c.id, b.company_name, ag.agency_name
      ) row), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object('application_id', r.application_id, 'campaign_id', c.id, 'campaign_name', c.name,
               'workspace_name', b.company_name, 'creator_name', p.full_name, 'instagram_handle', p.instagram_handle,
               'gross', coalesce(a.final_payout, c.base_payout), 'application_status', a.status,
               'note', r.note, 'reported_at', r.reported_at) order by r.reported_at)
      from creator_security.creator_payment_reports r
      join public.campaign_influencers a on a.id = r.application_id
      join public.campaigns c on c.id = a.campaign_id
      join public.brand_profiles b on b.id = c.brand_id
      join public.influencer_profiles p on p.id = a.influencer_id
      where not r.received and r.resolved_at is null), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(h order by h.created_at desc) from (
        select l.id, l.action, l.note, l.created_at, c.name as campaign_name, p.full_name as creator_name
        from creator_security.payment_admin_actions l
        join public.campaigns c on c.id = l.campaign_id
        left join public.campaign_influencers a on a.id = l.application_id
        left join public.influencer_profiles p on p.id = a.influencer_id
        order by l.created_at desc limit 20) h), '[]'::jsonb)
  );
end
$$;

create or replace function public.admin_remind_payment(campaign uuid, note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.campaigns%rowtype;
begin
  perform creator_security.require_finance_admin();
  select * into c from public.campaigns where id = campaign;
  if not found then raise exception 'Campaign not found' using errcode = 'P0002'; end if;
  if exists (select 1 from creator_security.payment_admin_actions where campaign_id = campaign
             and action = 'reminded_brand' and created_at > now() - interval '12 hours') then
    raise exception 'A reminder was already sent in the last 12 hours' using errcode = 'P0001';
  end if;
  perform creator_security.notice_workspace(c.brand_id, 'payment_reminder', 'Reminder from Dotfluence: creator payment pending',
    c.name || coalesce(': ' || nullif(trim(note), ''), ': please pay approved creators through Dotfluence.'),
    jsonb_build_object('campaign_id', c.id, 'payment_due_date', c.payment_due_date));
  insert into creator_security.payment_admin_actions(campaign_id, action, note, actor)
    values (campaign, 'reminded_brand', nullif(trim(note), ''), auth.uid());
end
$$;

create or replace function public.admin_record_creator_paid(application uuid, note text)
returns void language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare a public.campaign_influencers%rowtype;
begin
  perform creator_security.require_finance_admin();
  if nullif(trim(note), '') is null then
    raise exception 'Add a note: payment reference or how it was paid' using errcode = 'P0001';
  end if;
  select * into a from public.campaign_influencers where id = application for update;
  if not found or a.status not in ('completed', 'paid') then
    raise exception 'Only approved creators can be marked paid' using errcode = 'P0001';
  end if;
  update public.campaign_influencers set status = 'paid', funding_status = 'settled' where id = application;
  update creator_security.creator_payment_reports set resolved_at = now(), resolved_by = auth.uid(),
    resolution_note = trim(note) where application_id = application and resolved_at is null;
  insert into creator_security.payment_admin_actions(campaign_id, application_id, action, note, actor)
    values (a.campaign_id, application, 'recorded_paid', trim(note), auth.uid());
end
$$;

create or replace function public.admin_extend_payment_deadline(campaign uuid, new_date date, note text)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.campaigns%rowtype;
begin
  perform creator_security.require_finance_admin();
  if nullif(trim(note), '') is null then raise exception 'Add a reason for the new deadline' using errcode = 'P0001'; end if;
  if new_date is null or new_date < creator_security.india_today() then
    raise exception 'Choose a deadline from today onwards' using errcode = 'P0001';
  end if;
  select * into c from public.campaigns where id = campaign for update;
  if not found then raise exception 'Campaign not found' using errcode = 'P0002'; end if;
  update public.campaigns set payment_due_date = new_date where id = campaign;
  perform creator_security.notice_workspace(c.brand_id, 'payment_deadline_changed', 'Payment deadline moved to ' || to_char(new_date, 'DD Mon YYYY'),
    c.name || ': ' || trim(note), jsonb_build_object('campaign_id', c.id, 'payment_due_date', new_date));
  insert into creator_security.payment_admin_actions(campaign_id, action, note, actor)
    values (campaign, 'extended_deadline', to_char(c.payment_due_date, 'DD Mon') || ' → ' || to_char(new_date, 'DD Mon') || ': ' || trim(note), auth.uid());
end
$$;

create or replace function public.admin_resolve_payment_report(application uuid, note text)
returns void language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare campaign uuid;
begin
  perform creator_security.require_finance_admin();
  if nullif(trim(note), '') is null then raise exception 'Add a note on how this was resolved' using errcode = 'P0001'; end if;
  update creator_security.creator_payment_reports set resolved_at = now(), resolved_by = auth.uid(), resolution_note = trim(note)
    where application_id = application and resolved_at is null;
  if not found then raise exception 'This report is already resolved' using errcode = 'P0001'; end if;
  select campaign_id into campaign from public.campaign_influencers where id = application;
  insert into creator_security.payment_admin_actions(campaign_id, application_id, action, note, actor)
    values (campaign, application, 'resolved_report', trim(note), auth.uid());
end
$$;

do $$ declare f text; begin
  foreach f in array array['public.read_admin_payment_issues()', 'public.admin_remind_payment(uuid, text)',
    'public.admin_record_creator_paid(uuid, text)', 'public.admin_extend_payment_deadline(uuid, date, text)',
    'public.admin_resolve_payment_report(uuid, text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
