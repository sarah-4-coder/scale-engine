create table creator_security.campaign_publishing_access (
  account_id uuid primary key,
  free_used boolean not null default false,
  credits integer not null default 0 check (credits >= 0),
  paid_until timestamptz
);

create table creator_security.campaign_publish_history (
  campaign_id uuid primary key
);

create table creator_security.campaign_access_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  account_name text not null,
  plan text not null check (plan in ('campaign', 'monthly')),
  price_rupees integer not null check (price_rupees > 0),
  status text not null default 'pending' check (status in ('pending', 'activated', 'declined')),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  payment_reference text
);

create unique index campaign_access_one_pending
on creator_security.campaign_access_requests(account_id) where status = 'pending';

create unique index campaign_access_payment_reference
on creator_security.campaign_access_requests(lower(payment_reference)) where payment_reference is not null;

revoke all on creator_security.campaign_publishing_access, creator_security.campaign_publish_history,
  creator_security.campaign_access_requests from public, anon, authenticated;

-- Keep historical publications usable, including campaigns reopened after launch.
insert into creator_security.campaign_publish_history(campaign_id)
select id from public.campaigns where status is distinct from 'draft';

insert into creator_security.campaign_publishing_access(account_id, free_used)
select distinct coalesce(b.agency_id, b.id), true
from public.campaigns c join public.brand_profiles b on b.id = c.brand_id
where c.status is distinct from 'draft' and c.managed_by_dotfluence is not true;

create function creator_security.publishing_account(workspace uuid)
returns table(account_id uuid, account_name text, campaign_price integer, monthly_price integer)
language sql stable set search_path = ''
as $$
  select coalesce(b.agency_id, b.id), coalesce(a.agency_name, b.company_name, 'Workspace'),
    case when b.agency_id is null then 999 else 1499 end,
    case when b.agency_id is null then 2999 else 4999 end
  from public.brand_profiles b left join public.agency_profiles a on a.id = b.agency_id
  where b.id = workspace
$$;

create function creator_security.check_campaign_publish_access()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  billing_account uuid;
  access_row creator_security.campaign_publishing_access%rowtype;
begin
  if new.status is distinct from 'active' or new.brand_id is null then return new; end if;
  if exists (select 1 from creator_security.campaign_publish_history where campaign_id = new.id) then
    return new;
  end if;
  if auth.uid() is null or public.has_role(auth.uid(), 'admin'::public.app_role) then
    insert into creator_security.campaign_publish_history(campaign_id) values (new.id) on conflict do nothing;
    return new;
  end if;
  if new.managed_by_dotfluence is true then return new; end if;

  select account_id into strict billing_account from creator_security.publishing_account(new.brand_id);
  insert into creator_security.campaign_publishing_access(account_id) values (billing_account)
    on conflict do nothing;
  select * into strict access_row from creator_security.campaign_publishing_access
    where account_id = billing_account for update;

  insert into creator_security.campaign_publish_history(campaign_id) values (new.id) on conflict do nothing;
  if not found then return new; end if;

  if not access_row.free_used then
    update creator_security.campaign_publishing_access set free_used = true where account_id = billing_account;
  elsif access_row.paid_until > now() then
    return new;
  elsif access_row.credits > 0 then
    update creator_security.campaign_publishing_access set credits = credits - 1 where account_id = billing_account;
  else
    raise exception 'Publishing access required. Choose a campaign pass or monthly plan.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger enforce_campaign_publish_access
before insert or update of status, brand_id, managed_by_dotfluence on public.campaigns
for each row execute function creator_security.check_campaign_publish_access();

create function public.read_campaign_publishing_access(workspace uuid)
returns table(free_available boolean, credits integer, paid_until timestamptz, campaign_price integer,
  monthly_price integer, pending_plan text, pending_price integer, shared boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  return query
    select not coalesce(s.free_used, false), coalesce(s.credits, 0), s.paid_until, a.campaign_price, a.monthly_price,
      r.plan, r.price_rupees, a.account_id <> workspace
    from creator_security.publishing_account(workspace) a
    left join creator_security.campaign_publishing_access s using (account_id)
    left join creator_security.campaign_access_requests r on r.account_id = a.account_id and r.status = 'pending';
end
$$;

create function public.request_campaign_publishing_access(workspace uuid, requested_plan text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare request_id uuid;
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  if requested_plan is null or requested_plan not in ('campaign', 'monthly') then
    raise exception 'Choose a valid publishing plan';
  end if;
  insert into creator_security.campaign_access_requests(account_id, account_name, plan, price_rupees)
  select account_id, account_name, requested_plan,
    case requested_plan when 'monthly' then monthly_price else campaign_price end
  from creator_security.publishing_account(workspace)
  on conflict (account_id) where status = 'pending' do nothing
  returning id into request_id;
  if request_id is null then raise exception 'This account already has a pending request'; end if;
  return request_id;
end
$$;

create function public.list_campaign_access_requests()
returns table(id uuid, account_name text, plan text, price_rupees integer, requested_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  return query select r.id, r.account_name, r.plan, r.price_rupees, r.requested_at
    from creator_security.campaign_access_requests r where r.status = 'pending'
    order by r.requested_at, r.id;
end
$$;

create function public.resolve_campaign_access_request(request_id uuid, approved boolean, reference text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  request_row creator_security.campaign_access_requests%rowtype;
  paid_reference text := nullif(btrim(reference), '');
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if approved is null or (approved and (paid_reference is null or length(paid_reference) > 120)) then
    raise exception 'Enter a payment reference of up to 120 characters';
  end if;
  update creator_security.campaign_access_requests r
    set status = case when approved then 'activated' else 'declined' end,
        resolved_by = auth.uid(), resolved_at = now(),
        payment_reference = case when approved then paid_reference end
    where r.id = request_id and r.status = 'pending'
    returning r.* into request_row;
  if not found then raise exception 'This request has already been resolved'; end if;
  if not approved then return; end if;

  insert into creator_security.campaign_publishing_access as current_access(account_id, credits, paid_until)
  values (request_row.account_id, case when request_row.plan = 'campaign' then 1 else 0 end,
    case when request_row.plan = 'monthly' then now() + interval '1 month' end)
  on conflict (account_id) do update set
    credits = current_access.credits + excluded.credits,
    paid_until = case when excluded.paid_until is null then current_access.paid_until
      else greatest(current_access.paid_until, now()) + interval '1 month' end;
end
$$;

revoke all on function creator_security.publishing_account(uuid), creator_security.check_campaign_publish_access() from public, anon, authenticated;
revoke all on function public.read_campaign_publishing_access(uuid), public.request_campaign_publishing_access(uuid,text),
  public.list_campaign_access_requests(), public.resolve_campaign_access_request(uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.read_campaign_publishing_access(uuid), public.request_campaign_publishing_access(uuid,text),
  public.list_campaign_access_requests(), public.resolve_campaign_access_request(uuid,boolean,text) to authenticated;
