-- Recovered from production migration history (version 20261202162456, campaign_finance_pilot).
-- It was applied to production but missing from this repository.
create schema if not exists campaign_finance;
revoke all on schema campaign_finance from public, anon, authenticated;

create table campaign_finance.records (
  campaign_id uuid primary key references public.campaigns(id),
  payer_name text not null check (length(trim(payer_name)) between 1 and 160),
  payer_kind text not null check (payer_kind in ('brand','agency')),
  billing_email text not null check (length(billing_email) <= 254 and billing_email like '%_@_%._%'),
  authority_reference text not null check (length(trim(authority_reference)) between 1 and 240),
  approval_due date not null,
  funding_due date not null check (funding_due >= approval_due),
  settlement_days integer not null check (settlement_days between 1 and 60),
  fee_percent numeric(5,2) not null check (fee_percent between 0 and 100),
  terms_by uuid not null,
  terms_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by uuid,
  invoice_reference text unique
);

create table campaign_finance.items (
  campaign_id uuid not null references campaign_finance.records(campaign_id),
  application_id uuid primary key references public.campaign_influencers(id),
  creator_id uuid not null references public.influencer_profiles(id),
  creator_name text not null,
  gross_paise bigint not null check (gross_paise > 0),
  withheld_paise bigint not null check (withheld_paise between 0 and gross_paise),
  fee_paise bigint not null check (fee_paise >= 0)
);
create index on campaign_finance.items(campaign_id);
create index on campaign_finance.items(creator_id);

create table campaign_finance.evidence (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references campaign_finance.records(campaign_id),
  application_id uuid references campaign_finance.items(application_id),
  reference text not null check (length(trim(reference)) between 4 and 120),
  amount_paise bigint not null check (amount_paise > 0),
  recorded_by uuid not null,
  recorded_at timestamptz not null default now()
);
create unique index campaign_finance_evidence_ref on campaign_finance.evidence(lower(reference));
create unique index campaign_finance_creator_payment on campaign_finance.evidence(application_id) where application_id is not null;
create index on campaign_finance.evidence(campaign_id);

alter table campaign_finance.records enable row level security;
alter table campaign_finance.items enable row level security;
alter table campaign_finance.evidence enable row level security;

create function campaign_finance.operator(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    creator_security.manages_campaign(target) or public.has_role(auth.uid(), 'admin'::public.app_role)
  )
$$;

create function public.read_campaign_finance(target uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  terms campaign_finance.records%rowtype;
  roster jsonb;
  evidence jsonb;
begin
  if not campaign_finance.operator(target) then raise exception 'Campaign finance access required' using errcode='42501'; end if;
  select * into terms from campaign_finance.records r where r.campaign_id=target;
  if terms.locked_at is not null then
    select coalesce(jsonb_agg(to_jsonb(i) order by i.creator_name,i.application_id),'[]'::jsonb) into roster
    from campaign_finance.items i where i.campaign_id=target;
  else
    select coalesce(jsonb_agg(jsonb_build_object('application_id',a.id,'creator_name',coalesce(p.full_name,'Creator'),
      'gross_paise',coalesce(a.final_payout,c.base_payout)::bigint*100) order by p.full_name,a.id),'[]'::jsonb) into roster
    from public.campaign_influencers a join public.campaigns c on c.id=a.campaign_id
    join public.influencer_profiles p on p.id=a.influencer_id
    where a.campaign_id=target and c.type='paid' and a.status='completed' and coalesce(a.funding_status,'unfunded')='unfunded'
      and coalesce(a.final_payout,c.base_payout)>0
      and exists(select 1 from public.contracts signed where signed.campaign_influencer_id=a.id and signed.status='signed');
  end if;
  select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]'::jsonb) into evidence
  from campaign_finance.evidence e where e.campaign_id=target;
  return jsonb_build_object('terms',case when terms.campaign_id is not null then to_jsonb(terms) end,'items',roster,'evidence',evidence);
end;
$$;

create function public.update_campaign_finance(target uuid, action text, payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c public.campaigns%rowtype;
  r campaign_finance.records%rowtype;
  app_id uuid;
  transfer_amount bigint;
  invoice_total bigint;
  collected bigint;
  inserted_count integer;
  actor uuid := auth.uid();
begin
  if not campaign_finance.operator(target) then raise exception 'Campaign finance access required' using errcode='42501'; end if;
  select * into c from public.campaigns where id=target for update;
  if not found or c.type is distinct from 'paid' then raise exception 'Finance requires a paid campaign'; end if;
  select * into r from campaign_finance.records where campaign_id=target;
  if action='terms' then
    if r.locked_at is not null then raise exception 'The issued payout sheet is locked'; end if;
    insert into campaign_finance.records(campaign_id,payer_name,payer_kind,billing_email,authority_reference,approval_due,funding_due,
      settlement_days,fee_percent,terms_by)
    values(target,trim(payload->>'payer_name'),payload->>'payer_kind',trim(payload->>'billing_email'),
      trim(payload->>'authority_reference'),(payload->>'approval_due')::date,(payload->>'funding_due')::date,
      (payload->>'settlement_days')::integer,coalesce(c.platform_fee_percent,case when c.managed_by_dotfluence then 17 else 7 end),actor)
    on conflict(campaign_id) do update set payer_name=excluded.payer_name,payer_kind=excluded.payer_kind,
      billing_email=excluded.billing_email,authority_reference=excluded.authority_reference,approval_due=excluded.approval_due,
      funding_due=excluded.funding_due,settlement_days=excluded.settlement_days,fee_percent=excluded.fee_percent,
      terms_by=actor,terms_at=now();
  elsif action='lock' and r.campaign_id is not null and r.locked_at is null then
    if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items') not between 1 and 500
       or payload->>'approved' is distinct from 'true' then raise exception 'Confirm the approved payout sheet'; end if;
    perform 1 from public.campaign_influencers a
      join jsonb_to_recordset(payload->'items') x(application_id uuid, gross_paise bigint, withheld_paise bigint) on a.id=x.application_id
      where a.campaign_id=target order by a.id for update of a;
    insert into campaign_finance.items(campaign_id,application_id,creator_id,creator_name,gross_paise,withheld_paise,fee_paise)
      select target,a.id,p.id,coalesce(p.full_name,'Creator'),x.gross_paise,x.withheld_paise,round(x.gross_paise*r.fee_percent/100)::bigint
      from jsonb_to_recordset(payload->'items') x(application_id uuid, gross_paise bigint, withheld_paise bigint)
      join public.campaign_influencers a on a.id=x.application_id and a.campaign_id=target
      join public.influencer_profiles p on p.id=a.influencer_id
      where a.status='completed' and coalesce(a.funding_status,'unfunded')='unfunded'
        and x.gross_paise=coalesce(a.final_payout,c.base_payout)::bigint*100
        and exists(select 1 from public.contracts signed where signed.campaign_influencer_id=a.id and signed.status='signed');
    get diagnostics inserted_count = row_count;
    if inserted_count<>jsonb_array_length(payload->'items') then raise exception 'The roster or agreed rates changed. Reload and review the payout sheet again.'; end if;
    update campaign_finance.records set locked_at=now(),locked_by=actor,invoice_reference='DF-'||upper(replace(target::text,'-',''))
      where campaign_id=target;
  elsif action in ('receipt','settlement') and r.locked_at is not null then
    if not public.has_role(actor,'admin'::public.app_role) then raise exception 'Dotfluence finance verification required' using errcode='42501'; end if;
    select coalesce(sum(gross_paise+fee_paise),0) into invoice_total from campaign_finance.items where campaign_id=target;
    select coalesce(sum(amount_paise),0) into collected from campaign_finance.evidence where campaign_id=target and application_id is null;
    if action='receipt' then
      transfer_amount := (payload->>'amount_paise')::bigint;
      if transfer_amount is null or transfer_amount <= 0 or transfer_amount > invoice_total-collected then
        raise exception 'Receipt amount must be positive and cannot exceed the outstanding amount';
      end if;
    else
      if collected<>invoice_total then raise exception 'The full campaign amount must clear before recording a creator settlement'; end if;
      app_id := (payload->>'application_id')::uuid;
      select i.gross_paise-i.withheld_paise into transfer_amount from campaign_finance.items i
        join public.campaign_influencers a on a.id=i.application_id
        where i.campaign_id=target and i.application_id=app_id and a.status='completed'
          and coalesce(a.funding_status,'unfunded')='unfunded' for update of a;
      if transfer_amount is null or transfer_amount <= 0 then raise exception 'This application has no eligible payout'; end if;
    end if;
    insert into campaign_finance.evidence(campaign_id,application_id,reference,amount_paise,recorded_by)
      values(target,app_id,trim(payload->>'reference'),transfer_amount,actor);
  else
    raise exception 'This action is unavailable for the campaign finance state';
  end if;
  return public.read_campaign_finance(target);
end;
$$;

create function public.read_my_campaign_finance(target uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('gross_paise',i.gross_paise,'withheld_paise',i.withheld_paise,
    'settled',exists(select 1 from campaign_finance.evidence e where e.application_id=i.application_id),
    'funding_due',r.funding_due,'settlement_days',r.settlement_days,
    'cleared', (select coalesce(sum(e.amount_paise),0) from campaign_finance.evidence e where e.campaign_id=target and e.application_id is null)
      = (select sum(s.gross_paise+s.fee_paise) from campaign_finance.items s where s.campaign_id=target))
  from campaign_finance.items i join campaign_finance.records r on r.campaign_id=i.campaign_id
  join public.influencer_profiles p on p.id=i.creator_id
  where i.campaign_id=target and p.user_id=auth.uid() and auth.uid() is not null
  limit 1
$$;

revoke all on function public.read_campaign_finance(uuid),public.update_campaign_finance(uuid,text,jsonb),
  public.read_my_campaign_finance(uuid) from public, anon, authenticated;
grant execute on function public.read_campaign_finance(uuid),public.update_campaign_finance(uuid,text,jsonb),
  public.read_my_campaign_finance(uuid) to authenticated;

-- Once included in an issued payout sheet, an application cannot be changed by legacy settlement controls.
create function campaign_finance.guard_locked_application() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists(select 1 from campaign_finance.items i where i.application_id=old.id) then
    if tg_op='DELETE' then raise exception 'This application belongs to a locked finance sheet'; end if;
    if row(new.campaign_id,new.influencer_id,new.status,new.funding_status,new.final_payout,new.net_payout,new.platform_fee_amount,new.tds_amount)
       is distinct from row(old.campaign_id,old.influencer_id,old.status,old.funding_status,old.final_payout,old.net_payout,old.platform_fee_amount,old.tds_amount)
    then raise exception 'This application belongs to a locked finance sheet. Use Campaign Finance.'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger protect_locked_campaign_finance
before update or delete on public.campaign_influencers
for each row execute function campaign_finance.guard_locked_application();

create function public.read_admin_campaign_finances() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Finance administration required' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(summary) order by summary.funding_due,summary.campaign_id),'[]'::jsonb)
    from (
      select r.campaign_id,c.name as campaign_name,r.payer_name,r.funding_due,r.invoice_reference,
        coalesce(i.amount_due,0) as amount_due_paise,coalesce(e.receipts,0) as received_paise,
        coalesce(e.settlements,0) as settled_paise
      from campaign_finance.records r join public.campaigns c on c.id=r.campaign_id
      left join lateral (select sum(x.gross_paise+x.fee_paise) as amount_due
        from campaign_finance.items x where x.campaign_id=r.campaign_id) i on true
      left join lateral (select sum(x.amount_paise) filter(where x.application_id is null) as receipts,
        sum(x.amount_paise) filter(where x.application_id is not null) as settlements
        from campaign_finance.evidence x where x.campaign_id=r.campaign_id) e on true
    ) summary
  );
end;
$$;
revoke all on function public.read_admin_campaign_finances() from public, anon, authenticated;
grant execute on function public.read_admin_campaign_finances() to authenticated;
