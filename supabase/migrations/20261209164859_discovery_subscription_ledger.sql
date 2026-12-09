alter table creator_security.discovery_subscription_orders
  add column origin_workspace_id uuid references public.brand_profiles(id) on delete set null;
create index discovery_subscription_origin on creator_security.discovery_subscription_orders(origin_workspace_id)
  where origin_workspace_id is not null;

-- Attribute historical orders only when exactly one eligible workspace existed at checkout.
with origins as (
  select o.id, (array_agg(b.id))[1] as workspace_id
  from creator_security.discovery_subscription_orders o
  join public.brand_profiles b on coalesce(b.agency_id,b.id)=o.account_id and b.created_at<=o.created_at
  where o.origin_workspace_id is null
  group by o.id having count(*)=1
)
update creator_security.discovery_subscription_orders o set origin_workspace_id=origins.workspace_id
from origins where origins.id=o.id;

create or replace function public.reserve_discovery_subscription(workspace uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare account record; order_id uuid;
begin
  if not creator_security.manages_campaign_workspace(workspace) then raise exception 'Workspace access required' using errcode='42501'; end if;
  select * into strict account from creator_security.publishing_account(workspace);
  perform pg_advisory_xact_lock(hashtextextended('discovery-subscription:'||account.account_id,0));
  if creator_security.discovery_subscription_until(workspace)>now() then raise exception 'Discovery is already active'; end if;
  insert into creator_security.discovery_subscription_orders as existing(account_id,account_name,origin_workspace_id)
    values(account.account_id,account.account_name,workspace)
    on conflict(account_id) where verified_at is null do update
      set origin_workspace_id=coalesce(existing.origin_workspace_id,excluded.origin_workspace_id)
    returning id into order_id;
  return order_id;
end
$$;

create or replace function public.read_admin_finance_activity(page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return (
    with activity as (
      select 'ledger'::text as source, t.id::text as id, t.created_at as occurred_at,
        t.type, t.status, t.amount, t.currency, t.description, t.provider_tx_id as reference,
        t.campaign_id, p.full_name as creator_name, p.instagram_handle, null::text as billing_account, null::uuid as origin_workspace_id, null::uuid as discovery_account_id, null::timestamptz as access_until
      from public.transactions t
      left join public.influencer_profiles p on p.id = t.influencer_id
      union all
      select 'checkout', r.order_id, r.confirmed_at, 'checkout_funding', 'confirmed',
        r.amount_paise / 100.0, 'INR', 'Campaign checkout confirmed',
        r.payment_id, r.campaign_id, null, null, null, null, null, null
      from public.campaign_checkout_receipts r where r.confirmed_at is not null
      union all
      select 'checkout', d.application_id::text, d.distributed_at, 'recorded_distribution', 'recorded',
        (r.allocations->d.application_id::text->>'net_paise')::numeric / 100.0,
        'INR', 'Creator distribution recorded in the app', d.order_id, r.campaign_id,
        p.full_name, p.instagram_handle, null, null, null, null
      from public.campaign_checkout_distributions d
      join public.campaign_checkout_receipts r on r.order_id = d.order_id
      join public.campaign_influencers i on i.id = d.application_id
      left join public.influencer_profiles p on p.id = i.influencer_id
      union all
      select 'publishing', r.id::text, coalesce(r.resolved_at, r.requested_at),
        case r.plan when 'monthly' then 'publishing_subscription' else 'publishing_pass' end,
        r.status, r.price_rupees, 'INR', 'Workspace publishing access', r.payment_reference,
        null, null, null, r.account_name, null, null, null
      from creator_security.campaign_access_requests r
      union all
      select 'discovery', o.id::text, o.verified_at, 'discovery_subscription', 'verified_test',
        o.fee_rupees, 'INR', 'Influencer Discovery subscription verified in Razorpay Test Mode',
        o.test_payment_id, null, null, null, o.account_name, o.origin_workspace_id, o.account_id, o.access_until
      from creator_security.discovery_subscription_orders o where o.verified_at is not null
    ), page as (
      select a.*, c.name as campaign_name, coalesce(b.company_name, origin.company_name) as brand_name, coalesce(g.agency_name, buyer.agency_name) as agency_name
      from activity a
      left join public.campaigns c on c.id = a.campaign_id
      left join public.brand_profiles b on b.id = c.brand_id
      left join public.agency_profiles g on g.id = b.agency_id
      left join public.brand_profiles origin on origin.id=a.origin_workspace_id
      left join public.agency_profiles buyer on buyer.id=a.discovery_account_id
      order by a.occurred_at desc nulls last, a.source, a.id
      limit 500 offset greatest(coalesce(page_offset, 0), 0)
    )
    select coalesce(jsonb_agg(to_jsonb(page) order by occurred_at desc nulls last, source, id), '[]'::jsonb)
    from page
  );
end
$$;
revoke all on function public.read_admin_finance_activity(integer) from public, anon, authenticated;
grant execute on function public.read_admin_finance_activity(integer) to authenticated;

create function public.read_workspace_finance_activity(workspace uuid, page_offset integer, client_only boolean)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;

  return (
    with workspace_campaigns as (
      select id, name from public.campaigns where brand_id = workspace
    ), activity as (
      select 'ledger:' || t.id::text as id, t.created_at as occurred_at, t.type,
        t.status, t.amount, t.currency, t.provider_tx_id as reference,
        c.id as campaign_id, c.name as campaign_name, null::text as buyer_workspace, null::timestamptz as access_until
      from workspace_campaigns c join public.transactions t on t.campaign_id = c.id
      where t.type in ('brand_inflow', 'influencer_payout', 'platform_fee', 'agency_fee')
      union all
      select 'checkout:' || r.order_id, r.confirmed_at, 'checkout_funding', 'confirmed',
        r.amount_paise / 100.0, 'INR', r.payment_id, c.id, c.name, null, null
      from workspace_campaigns c join public.campaign_checkout_receipts r on r.campaign_id = c.id
      where r.confirmed_at is not null
      union all
      select 'distribution:' || d.application_id::text, d.distributed_at, 'recorded_distribution', 'recorded',
        (r.allocations->d.application_id::text->>'net_paise')::numeric / 100.0, 'INR', d.order_id, c.id, c.name, null, null
      from workspace_campaigns c join public.campaign_checkout_receipts r on r.campaign_id = c.id
      join public.campaign_checkout_distributions d on d.order_id = r.order_id
      union all
      select 'publishing:' || r.id::text, coalesce(r.resolved_at, r.requested_at),
        case r.plan when 'monthly' then 'publishing_subscription' else 'publishing_pass' end,
        r.status, r.price_rupees, 'INR', r.payment_reference, null, null, null, null
      from creator_security.publishing_account(workspace) a
      join creator_security.campaign_access_requests r on r.account_id = a.account_id
      where client_only is not true
      union all
      select 'discovery:' || o.id::text, o.verified_at, 'discovery_subscription', 'verified_test',
        o.fee_rupees, 'INR', o.test_payment_id, null, null, origin.company_name, o.access_until
      from creator_security.publishing_account(workspace) a
      join creator_security.discovery_subscription_orders o on o.account_id=a.account_id
      left join public.brand_profiles origin on origin.id=o.origin_workspace_id
      where o.verified_at is not null and (client_only is not true or o.origin_workspace_id=workspace)
    ), page as (
      select * from activity order by occurred_at desc nulls last, id
      limit 100 offset greatest(coalesce(page_offset, 0), 0)
    )
    select coalesce(jsonb_agg(to_jsonb(page) order by occurred_at desc nulls last, id), '[]'::jsonb)
    from page
  );
end
$$;
revoke all on function public.read_workspace_finance_activity(uuid,integer,boolean) from public, anon, authenticated;
grant execute on function public.read_workspace_finance_activity(uuid,integer,boolean) to authenticated;

create or replace function public.read_workspace_finance_activity(workspace uuid,page_offset integer default 0)
returns jsonb language sql stable security invoker set search_path=''
as $$
  select public.read_workspace_finance_activity(workspace,page_offset,false)
$$;
