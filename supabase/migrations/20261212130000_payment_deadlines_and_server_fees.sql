-- Payment rules (confirmed Dec 2026):
--   * First campaign of a billing account, self-managed: 0% fee. Later self-managed: 7% plus a pass/plan.
--   * Dotfluence-managed: 17%, no pass needed.
--   * Brands pay through Dotfluence after the campaign, by a payment deadline they set at creation.
--   * Missed deadline: reminders, overdue banner, admin alert, and no new campaigns until paid.
-- Fees and creator amounts are computed here, never trusted from the browser.

alter table public.campaigns add column if not exists payment_due_date date;

create or replace function creator_security.creator_tds_percent() returns numeric
language sql immutable set search_path = '' as $$ select 10::numeric $$;

create or replace function creator_security.india_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- A creator counts as paid by the brand once checkout funding is confirmed or Dotfluence settled them.
create or replace function creator_security.application_paid_by_brand(application uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_influencers a where a.id = application
                   and (a.status = 'paid' or a.funding_status in ('funded', 'settled')))
      or exists (select 1 from public.campaign_checkout_receipts r
                 where r.confirmed_at is not null and application = any(r.application_ids))
$$;

create or replace function creator_security.overdue_campaigns(workspace uuid)
returns table (campaign_id uuid, campaign_name text, payment_due_date date, unpaid_creators integer, amount_due bigint)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.payment_due_date, count(*)::integer,
         sum(coalesce(a.final_payout, c.base_payout)
             + round(coalesce(a.final_payout, c.base_payout) * coalesce(c.platform_fee_percent, 0) / 100.0))::bigint
  from public.campaigns c join public.campaign_influencers a on a.campaign_id = c.id
  where c.brand_id = workspace and c.type = 'paid' and c.status <> 'archived'
    and c.payment_due_date < creator_security.india_today()
    and a.status = 'completed' and not creator_security.application_paid_by_brand(a.id)
  group by c.id, c.name, c.payment_due_date
$$;

-- Publishing: sets the fee, requires a payment deadline, and blocks workspaces with overdue payments.
create or replace function creator_security.check_campaign_publish_access()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  billing_account uuid;
  access_row creator_security.campaign_publishing_access%rowtype;
  tracked_count integer;
  consumed_request uuid;
  is_operator boolean := auth.uid() is not null and not public.has_role(auth.uid(), 'admin'::public.app_role);
begin
  if tg_op = 'UPDATE' then
    if is_operator then
      -- Fees are set by Dotfluence; the payment deadline is fixed once the campaign is published.
      new.platform_fee_percent := old.platform_fee_percent;
      if old.payment_due_date is not null and new.payment_due_date is distinct from old.payment_due_date then
        raise exception 'Contact Dotfluence to change the payment deadline' using errcode = '42501';
      end if;
    end if;
    if new.managed_by_dotfluence is true and old.managed_by_dotfluence is not true then
      new.platform_fee_percent := 17;
    end if;
  end if;

  if new.status is distinct from 'active' or new.brand_id is null then return new; end if;
  if exists (select 1 from creator_security.campaign_publish_history where campaign_id = new.id) then
    return new;
  end if;
  if not is_operator then
    insert into creator_security.campaign_publish_history(campaign_id) values (new.id) on conflict do nothing;
    return new;
  end if;

  if new.type = 'paid' and (new.payment_due_date is null or new.payment_due_date < creator_security.india_today()) then
    raise exception 'Choose a payment deadline for creator payouts' using errcode = 'P0001';
  end if;
  if exists (select 1 from creator_security.overdue_campaigns(new.brand_id)) then
    raise exception 'Payment overdue. Pay your pending creator payouts to publish new campaigns.' using errcode = 'P0001';
  end if;

  if new.managed_by_dotfluence is true then
    new.platform_fee_percent := 17;
    insert into creator_security.campaign_publish_history(campaign_id) values (new.id) on conflict do nothing;
    return new;
  end if;

  select account_id into strict billing_account from creator_security.publishing_account(new.brand_id);
  insert into creator_security.campaign_publishing_access(account_id) values (billing_account)
    on conflict do nothing;
  select * into strict access_row from creator_security.campaign_publishing_access
    where account_id = billing_account for update;

  insert into creator_security.campaign_publish_history(campaign_id) values (new.id) on conflict do nothing;
  if not found then return new; end if;

  if not access_row.free_used then
    update creator_security.campaign_publishing_access set free_used = true where account_id = billing_account;
    new.platform_fee_percent := 0;
  elsif access_row.paid_until > now() then
    new.platform_fee_percent := 7;
  elsif access_row.credits > 0 then
    select count(*) into tracked_count from creator_security.campaign_access_requests
      where account_id=billing_account and tracked_pass and used_at is null;
    if access_row.credits <= tracked_count then
      select id into consumed_request from creator_security.campaign_access_requests
        where account_id=billing_account and tracked_pass and used_at is null
        order by resolved_at,id limit 1 for update;
      update creator_security.campaign_access_requests set used_campaign_id=new.id,used_campaign_name=new.name,
        used_workspace_name=(select company_name from public.brand_profiles where id=new.brand_id),used_at=now()
        where id=consumed_request;
    end if;
    update creator_security.campaign_publishing_access set credits = credits - 1 where account_id = billing_account;
    new.platform_fee_percent := 7;
  else
    raise exception 'Publishing access required. Choose a campaign pass or monthly plan.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

drop trigger if exists enforce_campaign_publish_access on public.campaigns;
create trigger enforce_campaign_publish_access
before insert or update of status, brand_id, managed_by_dotfluence, platform_fee_percent, payment_due_date
on public.campaigns
for each row execute function creator_security.check_campaign_publish_access();

-- Creator amounts are fixed by the server when work is approved, and locked for operators afterwards.
create or replace function creator_security.set_creator_payout_amounts()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  c public.campaigns%rowtype;
  gross numeric;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select * into c from public.campaigns where id = new.campaign_id;
    if c.type = 'paid' then
      gross := coalesce(new.final_payout, c.base_payout, 0);
      new.final_payout := gross;
      new.platform_fee_amount := round(gross * coalesce(c.platform_fee_percent,
        case when c.managed_by_dotfluence then 17 else 7 end) / 100.0);
      new.tds_amount := round(gross * creator_security.creator_tds_percent() / 100.0);
      new.net_payout := gross - new.tds_amount;
    end if;
  elsif old.status in ('completed', 'paid')
     and auth.uid() is not null and not public.has_role(auth.uid(), 'admin'::public.app_role)
     and (new.final_payout, new.platform_fee_amount, new.tds_amount, new.net_payout)
         is distinct from (old.final_payout, old.platform_fee_amount, old.tds_amount, old.net_payout) then
    raise exception 'Approved payout amounts can only be changed by Dotfluence' using errcode = '42501';
  end if;
  if new.status = 'paid' and old.status is distinct from 'paid'
     and auth.uid() is not null and not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Only Dotfluence can mark a creator as paid' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function creator_security.set_creator_payout_amounts() from public, anon, authenticated;
drop trigger if exists set_creator_payout_amounts on public.campaign_influencers;
create trigger set_creator_payout_amounts
before update on public.campaign_influencers
for each row execute function creator_security.set_creator_payout_amounts();

-- Checkout quotes use the campaign fee and server TDS, not values stored by a browser.
create or replace function public.quote_campaign_checkout(applications uuid[]) returns jsonb
language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('campaign_id',c.id,'amount_paise',
    sum((amount.gross + amount.fee) * 100), 'allocations',
    jsonb_object_agg(a.id::text,jsonb_build_object('gross_paise',amount.gross * 100,'fee_paise',amount.fee * 100,
       'net_paise',(amount.gross - amount.tds) * 100)))
  from public.campaign_influencers a join public.campaigns c on c.id=a.campaign_id
  cross join lateral (select coalesce(a.final_payout,c.base_payout)::bigint as gross) g
  cross join lateral (select g.gross,
    round(g.gross * coalesce(c.platform_fee_percent,case when c.managed_by_dotfluence then 17 else 7 end)/100.0)::bigint as fee,
    round(g.gross * creator_security.creator_tds_percent()/100.0)::bigint as tds) amount
  where auth.uid() is not null and cardinality(applications) between 1 and 500 and a.id=any(applications)
    and c.type='paid' and a.status='completed' and coalesce(a.funding_status,'unfunded')='unfunded'
    and coalesce(a.final_payout,c.base_payout)>0
    and (public.has_role(auth.uid(),'admin'::public.app_role)
      or (creator_security.manages_campaign(c.id)
        and c.transfer_request_status is distinct from 'pending'))
    and not exists(select 1 from public.campaign_checkout_receipts r where r.campaign_id=c.id
      and r.confirmed_at is not null and a.id=any(r.application_ids))
  group by c.id having count(*)=cardinality(applications)
$$;

-- Workspace banner: overdue and due-soon campaigns.
create or replace function public.read_workspace_payment_status(workspace uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'overdue', coalesce((select jsonb_agg(to_jsonb(o) order by o.payment_due_date)
                         from creator_security.overdue_campaigns(workspace) o), '[]'::jsonb),
    'due_soon', coalesce((
      select jsonb_agg(jsonb_build_object('campaign_id', c.id, 'campaign_name', c.name,
               'payment_due_date', c.payment_due_date, 'unpaid_creators', x.unpaid) order by c.payment_due_date)
      from public.campaigns c
      cross join lateral (select count(*)::integer as unpaid from public.campaign_influencers a
        where a.campaign_id = c.id and a.status = 'completed'
          and not creator_security.application_paid_by_brand(a.id)) x
      where c.brand_id = workspace and c.type = 'paid' and c.status <> 'archived' and x.unpaid > 0
        and c.payment_due_date between creator_security.india_today() and creator_security.india_today() + 7), '[]'::jsonb)
  );
end
$$;
revoke all on function public.read_workspace_payment_status(uuid) from public, anon, authenticated;
grant execute on function public.read_workspace_payment_status(uuid) to authenticated;

-- Creator reports whether the brand's payment reached them.
create table if not exists creator_security.creator_payment_reports (
  application_id uuid primary key references public.campaign_influencers(id) on delete cascade,
  received boolean not null,
  note text check (note is null or length(note) <= 500),
  reported_at timestamptz not null default now()
);
alter table creator_security.creator_payment_reports enable row level security;
revoke all on creator_security.creator_payment_reports from public, anon, authenticated;

create or replace function public.report_creator_payment(application uuid, received boolean, note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  a public.campaign_influencers%rowtype;
  c public.campaigns%rowtype;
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
  insert into creator_security.creator_payment_reports(application_id, received, note)
    values (application, received, nullif(trim(note), ''))
    on conflict (application_id) do update set received = excluded.received, note = excluded.note, reported_at = now();
  if not received then
    perform creator_security.notify_admin_group('creator_payment_missing', 'Creator reports payment not received',
      c.name, jsonb_build_object('campaign_id', c.id, 'application_id', application, 'workspace_id', c.brand_id));
  end if;
end
$$;
revoke all on function public.report_creator_payment(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.report_creator_payment(uuid, boolean, text) to authenticated;

create or replace function public.read_my_payment_report(application uuid)
returns table (received boolean, reported_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.received, r.reported_at from creator_security.creator_payment_reports r
  join public.campaign_influencers a on a.id = r.application_id
  join public.influencer_profiles p on p.id = a.influencer_id
  where r.application_id = application and p.user_id = auth.uid()
$$;
revoke all on function public.read_my_payment_report(uuid) from public, anon, authenticated;
grant execute on function public.read_my_payment_report(uuid) to authenticated;

-- Admin view: overdue campaigns and creators who report no payment.
create or replace function public.read_admin_payment_issues()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Finance administration required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'overdue', coalesce((
      select jsonb_agg(to_jsonb(o) || jsonb_build_object('workspace_id', b.id, 'workspace_name', b.company_name)
                       order by o.payment_due_date)
      from public.brand_profiles b cross join lateral creator_security.overdue_campaigns(b.id) o), '[]'::jsonb),
    'not_received', coalesce((
      select jsonb_agg(jsonb_build_object('application_id', r.application_id, 'campaign_id', c.id, 'campaign_name', c.name,
               'creator_name', p.full_name, 'note', r.note, 'reported_at', r.reported_at) order by r.reported_at desc)
      from creator_security.creator_payment_reports r
      join public.campaign_influencers a on a.id = r.application_id
      join public.campaigns c on c.id = a.campaign_id
      join public.influencer_profiles p on p.id = a.influencer_id
      where not r.received), '[]'::jsonb)
  );
end
$$;
revoke all on function public.read_admin_payment_issues() from public, anon, authenticated;
grant execute on function public.read_admin_payment_issues() to authenticated;

-- Daily reminders: 3 days before, on the day, and once when overdue (also alerts admins).
create table if not exists creator_security.payment_reminder_log (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  kind text not null check (kind in ('due_soon', 'due_today', 'overdue')),
  due_date date not null,
  sent_at timestamptz not null default now(),
  primary key (campaign_id, kind, due_date)
);
alter table creator_security.payment_reminder_log enable row level security;
revoke all on creator_security.payment_reminder_log from public, anon, authenticated;

create or replace function creator_security.send_payment_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  row record;
  sent integer := 0;
  today date := creator_security.india_today();
begin
  for row in
    select c.id, c.name, c.brand_id, c.payment_due_date,
      case when c.payment_due_date = today + 3 then 'due_soon'
           when c.payment_due_date = today then 'due_today'
           else 'overdue' end as kind
    from public.campaigns c
    where c.type = 'paid' and c.status <> 'archived' and c.payment_due_date is not null
      and (c.payment_due_date in (today, today + 3) or c.payment_due_date < today)
      and exists (select 1 from public.campaign_influencers a where a.campaign_id = c.id and a.status = 'completed'
                  and not creator_security.application_paid_by_brand(a.id))
  loop
    insert into creator_security.payment_reminder_log(campaign_id, kind, due_date)
      values (row.id, row.kind, row.payment_due_date) on conflict do nothing;
    if not found then continue; end if;
    perform creator_security.notice_workspace(row.brand_id, 'payment_' || row.kind,
      case row.kind when 'due_soon' then 'Creator payment due in 3 days'
                    when 'due_today' then 'Creator payment due today'
                    else 'Creator payment overdue: new campaigns are paused' end,
      row.name, jsonb_build_object('campaign_id', row.id, 'payment_due_date', row.payment_due_date));
    if row.kind = 'overdue' then
      perform creator_security.notify_admin_group('payment_overdue', 'Brand payment overdue', row.name,
        jsonb_build_object('campaign_id', row.id, 'workspace_id', row.brand_id, 'payment_due_date', row.payment_due_date));
    end if;
    sent := sent + 1;
  end loop;
  return sent;
end
$$;
revoke all on function creator_security.send_payment_reminders() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'dotfluence-payment-reminders';
select cron.schedule('dotfluence-payment-reminders', '30 3 * * *', 'select creator_security.send_payment_reminders()');
