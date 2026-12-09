create table creator_security.discovery_subscription_orders (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  account_name text not null,
  fee_rupees integer not null default 799 check(fee_rupees=799),
  checkout_ref uuid unique,
  test_payment_id text unique,
  verified_at timestamptz,
  access_until timestamptz,
  created_at timestamptz not null default now(),
  check ((verified_at is null)=(access_until is null) and (verified_at is null)=(test_payment_id is null))
);
create unique index discovery_one_pending_subscription
  on creator_security.discovery_subscription_orders(account_id) where verified_at is null;
create index discovery_subscription_expiry
  on creator_security.discovery_subscription_orders(account_id,access_until desc) where access_until is not null;
alter table creator_security.discovery_subscription_orders enable row level security;
revoke all on creator_security.discovery_subscription_orders from public,anon,authenticated;

create function creator_security.discovery_subscription_until(workspace uuid)
returns timestamptz language sql stable set search_path='' as $$
  select max(o.access_until) from creator_security.publishing_account(workspace) a
  join creator_security.discovery_subscription_orders o on o.account_id=a.account_id
  where o.access_until is not null
$$;

create function public.read_discovery_subscription(workspace uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare account record; expiry timestamptz;
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode='42501';
  end if;
  select * into strict account from creator_security.publishing_account(workspace);
  expiry := creator_security.discovery_subscription_until(workspace);
  return jsonb_build_object('fee',799,'active',coalesce(expiry>now(),false),'access_until',expiry,
    'shared',account.account_id<>workspace,'purchase_id',
    (select id from creator_security.discovery_subscription_orders o where o.account_id=account.account_id and o.verified_at is null));
end
$$;

create function public.reserve_discovery_subscription(workspace uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare account record; order_id uuid;
begin
  if not creator_security.manages_campaign_workspace(workspace) then raise exception 'Workspace access required' using errcode='42501'; end if;
  select * into strict account from creator_security.publishing_account(workspace);
  perform pg_advisory_xact_lock(hashtextextended('discovery-subscription:'||account.account_id,0));
  if creator_security.discovery_subscription_until(workspace)>now() then raise exception 'Discovery is already active'; end if;
  insert into creator_security.discovery_subscription_orders(account_id,account_name)
    values(account.account_id,account.account_name) on conflict(account_id) where verified_at is null do nothing
    returning id into order_id;
  if order_id is null then
    select o.id into order_id from creator_security.discovery_subscription_orders o
      where o.account_id=account.account_id and o.verified_at is null;
  end if;
  return order_id;
end
$$;

create function public.reserve_discovery_subscription_test_checkout(target uuid,start_checkout boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item creator_security.discovery_subscription_orders%rowtype;
begin
  select * into strict item from creator_security.discovery_subscription_orders where id=target for update;
  if not exists (
    select 1 from public.brand_profiles b where coalesce(b.agency_id,b.id)=item.account_id
      and creator_security.manages_campaign_workspace(b.id)
  ) then raise exception 'Workspace access required' using errcode='42501'; end if;
  if item.verified_at is not null then return jsonb_build_object('status','paid_test'); end if;
  if start_checkout and item.checkout_ref is null then
    update creator_security.discovery_subscription_orders set checkout_ref=gen_random_uuid()
      where id=target returning * into item;
  end if;
  return jsonb_build_object('status','quoted','reference',item.checkout_ref,'amount',item.fee_rupees*100);
end
$$;

create function public.reconcile_discovery_subscription_test_checkout(target uuid,reference uuid,amount bigint,provider_status text,payment text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare item creator_security.discovery_subscription_orders%rowtype; latest timestamptz;
begin
  select * into strict item from creator_security.discovery_subscription_orders where id=target;
  perform pg_advisory_xact_lock(hashtextextended('discovery-subscription:'||item.account_id,0));
  select * into strict item from creator_security.discovery_subscription_orders where id=target for update;
  if reference is null or reference is distinct from item.checkout_ref or amount is distinct from item.fee_rupees::bigint*100 then return false; end if;
  if item.verified_at is not null then return item.test_payment_id=payment; end if;
  if provider_status in ('expired','cancelled') then
    update creator_security.discovery_subscription_orders set checkout_ref=null where id=target; return false;
  end if;
  if provider_status is distinct from 'paid' or payment is null or payment !~ '^pay_[A-Za-z0-9]+$' then return false; end if;
  select max(access_until) into latest from creator_security.discovery_subscription_orders where account_id=item.account_id;
  update creator_security.discovery_subscription_orders set verified_at=now(),test_payment_id=payment,
    access_until=greatest(now(),latest)+interval '1 month' where id=target;
  return true;
end
$$;

create function creator_security.has_paid_discovery_access(workspace uuid,creator uuid,creator_user uuid)
returns boolean language sql stable set search_path='' as $$
  select coalesce(creator_security.discovery_subscription_until(workspace)>now(),false) or exists(
    select 1 from creator_security.discovery_contact_purchases p where p.workspace_id=workspace
      and p.creator_id=creator and p.creator_user_id=creator_user and p.verified_at is not null)
$$;

create or replace function public.read_discovery_contact_quote(workspace uuid,creator uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare profile record; unlocked boolean;
begin
  if not creator_security.manages_campaign_workspace(workspace) then raise exception 'Workspace access required' using errcode='42501'; end if;
  select * into profile from creator_security.available_discovery_contact(creator);
  if not found then return jsonb_build_object('available',false); end if;
  unlocked := creator_security.has_paid_discovery_access(workspace,creator,profile.creator_user_id);
  return jsonb_build_object('available',profile.email is not null or profile.phone is not null,'unlocked',unlocked,
    'email',case when unlocked then profile.email end,'phone',case when unlocked then profile.phone end);
end
$$;

create or replace function public.read_creator_contacts(creator_ids uuid[] default null,target_campaign uuid default null)
returns table(id uuid,email text,phone_number text)
language sql stable security definer set search_path=''
as $$
  select p.id,
    case when p.user_id=auth.uid() or scope.is_admin then p.email else business.email end,
    case when p.user_id=auth.uid() or scope.is_admin then p.phone_number else business.phone end
  from public.influencer_profiles p
  cross join lateral (select public.has_role(auth.uid(),'admin'::public.app_role) as is_admin) scope
  left join public.campaigns c on c.id=target_campaign
  left join lateral (
    select c.brand_id is not null and creator_security.manages_campaign_workspace(c.brand_id)
      and creator_security.has_paid_discovery_access(c.brand_id,p.id,p.user_id)
      and exists(select 1 from public.campaign_influencers i where i.campaign_id=c.id and i.influencer_id=p.id) as entitled
  ) permissions on true
  left join lateral creator_security.available_discovery_contact(p.id) business on permissions.entitled
  where auth.uid() is not null and (
    creator_ids is null and p.user_id=auth.uid()
    or creator_ids is not null and p.id=any(creator_ids)
      and (p.user_id=auth.uid() or scope.is_admin or permissions.entitled)
  )
$$;

create function public.admin_read_discovery_subscribers()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(q) order by q.verified_at desc,q.account_id),'[]'::jsonb) from (
      select distinct on(o.account_id) o.account_id,o.account_name,o.fee_rupees,o.verified_at,o.access_until,o.test_payment_id,
        exists(select 1 from public.agency_profiles a where a.id=o.account_id) as agency
      from creator_security.discovery_subscription_orders o where o.verified_at is not null
      order by o.account_id,o.access_until desc,o.id
    ) q
  );
end
$$;

-- Retire per-creator checkout. Previously verified unlocks remain valid for that creator.
revoke execute on function public.reserve_discovery_contact(uuid,uuid),public.reserve_contact_test_checkout(uuid,boolean) from authenticated;
revoke execute on function public.reconcile_contact_test_checkout(uuid,uuid,bigint,text,text) from service_role;
revoke all on function creator_security.discovery_subscription_until(uuid),creator_security.has_paid_discovery_access(uuid,uuid,uuid),
  public.read_discovery_subscription(uuid),public.reserve_discovery_subscription(uuid),
  public.reserve_discovery_subscription_test_checkout(uuid,boolean),public.reconcile_discovery_subscription_test_checkout(uuid,uuid,bigint,text,text),
  public.admin_read_discovery_subscribers() from public,anon,authenticated;
grant execute on function public.read_discovery_subscription(uuid),public.reserve_discovery_subscription(uuid),
  public.reserve_discovery_subscription_test_checkout(uuid,boolean),public.admin_read_discovery_subscribers() to authenticated;
grant execute on function public.reconcile_discovery_subscription_test_checkout(uuid,uuid,bigint,text,text) to service_role;
