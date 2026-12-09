create function public.read_admin_finance_activity(page_offset integer default 0)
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
        t.campaign_id, p.full_name as creator_name, p.instagram_handle, null::text as billing_account
      from public.transactions t
      left join public.influencer_profiles p on p.id = t.influencer_id
      union all
      select 'checkout', r.order_id, r.confirmed_at, 'checkout_funding', 'confirmed',
        r.amount_paise / 100.0, 'INR', 'Campaign checkout confirmed',
        r.payment_id, r.campaign_id, null, null, null
      from public.campaign_checkout_receipts r where r.confirmed_at is not null
      union all
      select 'checkout', d.application_id::text, d.distributed_at, 'recorded_distribution', 'recorded',
        (r.allocations->d.application_id::text->>'net_paise')::numeric / 100.0,
        'INR', 'Creator distribution recorded in the app', d.order_id, r.campaign_id,
        p.full_name, p.instagram_handle, null
      from public.campaign_checkout_distributions d
      join public.campaign_checkout_receipts r on r.order_id = d.order_id
      join public.campaign_influencers i on i.id = d.application_id
      left join public.influencer_profiles p on p.id = i.influencer_id
      union all
      select 'publishing', r.id::text, coalesce(r.resolved_at, r.requested_at),
        case r.plan when 'monthly' then 'publishing_subscription' else 'publishing_pass' end,
        r.status, r.price_rupees, 'INR', 'Workspace publishing access', r.payment_reference,
        null, null, null, r.account_name
      from creator_security.campaign_access_requests r
    ), page as (
      select a.*, c.name as campaign_name, b.company_name as brand_name, g.agency_name
      from activity a
      left join public.campaigns c on c.id = a.campaign_id
      left join public.brand_profiles b on b.id = c.brand_id
      left join public.agency_profiles g on g.id = b.agency_id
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

create function public.read_workspace_finance_activity(workspace uuid, page_offset integer default 0)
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
        c.id as campaign_id, c.name as campaign_name
      from workspace_campaigns c join public.transactions t on t.campaign_id = c.id
      where t.type in ('brand_inflow', 'influencer_payout', 'platform_fee', 'agency_fee')
      union all
      select 'checkout:' || r.order_id, r.confirmed_at, 'checkout_funding', 'confirmed',
        r.amount_paise / 100.0, 'INR', r.payment_id, c.id, c.name
      from workspace_campaigns c join public.campaign_checkout_receipts r on r.campaign_id = c.id
      where r.confirmed_at is not null
      union all
      select 'distribution:' || d.application_id::text, d.distributed_at, 'recorded_distribution', 'recorded',
        (r.allocations->d.application_id::text->>'net_paise')::numeric / 100.0, 'INR', d.order_id, c.id, c.name
      from workspace_campaigns c join public.campaign_checkout_receipts r on r.campaign_id = c.id
      join public.campaign_checkout_distributions d on d.order_id = r.order_id
      union all
      select 'publishing:' || r.id::text, coalesce(r.resolved_at, r.requested_at),
        case r.plan when 'monthly' then 'publishing_subscription' else 'publishing_pass' end,
        r.status, r.price_rupees, 'INR', r.payment_reference, null, null
      from creator_security.publishing_account(workspace) a
      join creator_security.campaign_access_requests r on r.account_id = a.account_id
    ), page as (
      select * from activity order by occurred_at desc nulls last, id
      limit 100 offset greatest(coalesce(page_offset, 0), 0)
    )
    select coalesce(jsonb_agg(to_jsonb(page) order by occurred_at desc nulls last, id), '[]'::jsonb)
    from page
  );
end
$$;
revoke all on function public.read_workspace_finance_activity(uuid,integer) from public, anon, authenticated;
grant execute on function public.read_workspace_finance_activity(uuid,integer) to authenticated;
