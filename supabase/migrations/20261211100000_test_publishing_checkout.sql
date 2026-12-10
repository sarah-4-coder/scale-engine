alter table creator_security.campaign_access_requests drop constraint campaign_access_requests_payment_method_check;
alter table creator_security.campaign_access_requests add check(payment_method in ('manual','razorpay','razorpay_test'));
create table creator_security.publishing_test_accounts (account_id uuid primary key);
alter table creator_security.publishing_test_accounts enable row level security;
revoke all on creator_security.publishing_test_accounts from public,anon,authenticated;
create function public.reserve_test_publishing_checkout(workspace uuid, requested_plan text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  account record;
  request_row creator_security.campaign_access_requests%rowtype;
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  if requested_plan is not null and requested_plan not in ('campaign','monthly') then
    raise exception 'Choose a valid publishing plan';
  end if;

  select * into strict account from creator_security.publishing_account(workspace);
  if not exists (select 1 from creator_security.publishing_test_accounts where account_id=account.account_id) then return null; end if;
  if requested_plan is not null then
    insert into creator_security.campaign_access_requests(account_id,account_name,plan,price_rupees,payment_method)
    values(account.account_id,account.account_name,requested_plan,
      case when requested_plan='monthly' then account.monthly_price else account.campaign_price end,'razorpay_test')
    on conflict (account_id) where status='pending' do nothing;
  end if;
  select r.* into request_row from creator_security.campaign_access_requests r
    where r.account_id=account.account_id and r.status='pending';
  if not found then return null; end if;
  if request_row.payment_method<>'razorpay_test' then return jsonb_build_object('method','manual'); end if;
  return jsonb_build_object('method','razorpay_test','id',request_row.id,'plan',request_row.plan,'amount',request_row.price_rupees * 100);
end
$$;

create function public.reconcile_test_publishing_checkout(request_id uuid, provider_status text, amount_paise bigint, payment_id text default null)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  request_row creator_security.campaign_access_requests%rowtype;
begin
  select r.* into request_row from creator_security.campaign_access_requests r
    where r.id=request_id and r.payment_method='razorpay_test' and exists(select 1 from creator_security.publishing_test_accounts where account_id=r.account_id) for update;
  if not found then return false; end if;
  if amount_paise is distinct from request_row.price_rupees::bigint * 100 then
    raise exception 'Publishing payment amount does not match';
  end if;
  if request_row.status='activated' then return true; end if;
  if request_row.status <> 'pending' then return false; end if;
  if provider_status in ('cancelled','expired') then
    update creator_security.campaign_access_requests set status='declined', resolved_at=now() where id=request_id;
    return false;
  end if;
  if provider_status is distinct from 'paid' or payment_id is null or payment_id !~ '^pay_[A-Za-z0-9]+$' then
    raise exception 'Captured Razorpay payment required';
  end if;
  update creator_security.campaign_access_requests
    set status='activated', resolved_at=now(), payment_reference=payment_id where id=request_id;
  insert into creator_security.campaign_publishing_access as current_access(account_id, credits, paid_until)
  values (request_row.account_id, case when request_row.plan='campaign' then 1 else 0 end,
    case when request_row.plan='monthly' then now() + interval '1 month' end)
  on conflict (account_id) do update set credits=current_access.credits + excluded.credits,
    paid_until=case when excluded.paid_until is null then current_access.paid_until
      else greatest(current_access.paid_until,now()) + interval '1 month' end;
  return true;
end
$$;

revoke all on function public.reserve_test_publishing_checkout(uuid,text),public.reconcile_test_publishing_checkout(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.reserve_test_publishing_checkout(uuid,text) to authenticated;
grant execute on function public.reconcile_test_publishing_checkout(uuid,text,bigint,text) to service_role;
