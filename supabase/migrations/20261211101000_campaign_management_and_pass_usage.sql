alter table creator_security.campaign_access_requests
  add column tracked_pass boolean not null default false,
  add column used_campaign_id uuid,
  add column used_campaign_name text,
  add column used_workspace_name text,
  add column used_at timestamptz;
create unique index publishing_pass_campaign on creator_security.campaign_access_requests(used_campaign_id) where used_campaign_id is not null;
create function creator_security.track_activated_pass() returns trigger language plpgsql set search_path='' as $$
begin
  new.tracked_pass := new.plan='campaign';
  return new;
end $$;
create trigger track_activated_pass before update of status on creator_security.campaign_access_requests for each row
when (old.status='pending' and new.status='activated') execute function creator_security.track_activated_pass();

create function public.remove_workspace_campaign(campaign uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare target public.campaigns;
begin
  select * into target from public.campaigns c where c.id=campaign and creator_security.manages_campaign_workspace(c.brand_id) for update;
  if not found then raise exception 'Campaign not found in your workspace' using errcode='42501'; end if;
  if target.status='archived' then return false; end if;
  update public.campaigns set status='archived' where id=target.id;
  return true;
end $$;
revoke all on function public.remove_workspace_campaign(uuid) from public,anon,authenticated;
grant execute on function public.remove_workspace_campaign(uuid) to authenticated;

create or replace function creator_security.check_campaign_publish_access()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  billing_account uuid;
  access_row creator_security.campaign_publishing_access%rowtype;
  tracked_count integer;
  consumed_request uuid;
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
    select count(*) into tracked_count from creator_security.campaign_access_requests
      where account_id=billing_account and tracked_pass and used_at is null;
    -- Consume older, unattributed balances before purchases tracked by this migration.
    if access_row.credits <= tracked_count then
      select id into consumed_request from creator_security.campaign_access_requests
        where account_id=billing_account and tracked_pass and used_at is null
        order by resolved_at,id limit 1 for update;
      update creator_security.campaign_access_requests set used_campaign_id=new.id,used_campaign_name=new.name,
        used_workspace_name=(select company_name from public.brand_profiles where id=new.brand_id),used_at=now()
        where id=consumed_request;
    end if;
    update creator_security.campaign_publishing_access set credits = credits - 1 where account_id = billing_account;
  else
    raise exception 'Publishing access required. Choose a campaign pass or monthly plan.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create or replace function creator_security.campaign_change_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare subject text; kind text; meta jsonb:=jsonb_build_object('campaign_id',new.id,'workspace_id',new.brand_id);
begin
  if new.transfer_request_status is distinct from old.transfer_request_status then
    if new.transfer_request_status='pending' then perform creator_security.notify_admin_group('handover_requested','Campaign handover requested',new.name,meta);
    elsif new.transfer_request_status in ('accepted','rejected') then
      perform creator_security.notice_workspace(new.brand_id,'handover_decision','Campaign handover '||new.transfer_request_status,new.name,meta);
    end if;
  end if;
  if (new.name,new.description,new.deliverables,new.timeline,new.application_deadline,new.status) is distinct from
     (old.name,old.description,old.deliverables,old.timeline,old.application_deadline,old.status) then
    if public.has_role(auth.uid(),'admin') then
      perform creator_security.notice_workspace(new.brand_id,'campaign_updated','Admin updated your campaign',new.name,meta);
    end if;
    if new.status='archived' then
      subject:='Campaign removed'; kind:='campaign_removed';
    else
      subject:='Campaign details updated'; kind:='campaign_updated';
    end if;
    if old.status is distinct from 'draft' then
      insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
      select distinct p.user_id,'influencer',kind,subject,new.name,meta||jsonb_build_object('creator_section','content'),false
      from public.campaign_influencers i join public.influencer_profiles p on p.id=i.influencer_id
      where i.campaign_id=new.id and i.status::text not in ('not_shortlisted','rejected') and p.user_id is not null and p.user_id is distinct from auth.uid();
    end if;
    if not public.has_role(auth.uid(),'admin') and auth.uid() is not null then
      perform creator_security.notice_workspace(new.brand_id,kind,subject,new.name,meta);
      if new.admin_user_id is distinct from auth.uid() and public.has_role(new.admin_user_id,'admin') then
        insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
        values(new.admin_user_id,'admin',kind,subject,new.name,meta,false);
      end if;
    end if;
  end if;
  return null;
end $$;
create or replace function public.read_workspace_finance_activity(workspace uuid, page_offset integer, client_only boolean)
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
        case when r.payment_method='razorpay_test' and r.status='activated' then 'verified_test' else r.status end,
        r.price_rupees, 'INR', r.payment_reference, r.used_campaign_id, coalesce(linked.name,r.used_campaign_name), r.used_workspace_name,
        case when r.plan='monthly' and r.status='activated' then access.paid_until end
      from creator_security.publishing_account(workspace) a
      join creator_security.campaign_access_requests r on r.account_id = a.account_id
      left join public.campaigns linked on linked.id=r.used_campaign_id
      left join creator_security.campaign_publishing_access access on access.account_id=a.account_id
      where client_only is not true and (a.account_id=workspace or exists (select 1 from public.agency_profiles agency where agency.id=a.account_id and agency.user_id=auth.uid() and public.has_role(auth.uid(),'agency')))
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
