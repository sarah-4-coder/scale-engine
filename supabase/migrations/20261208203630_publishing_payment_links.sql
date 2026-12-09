alter table creator_security.campaign_access_requests
  add column payment_method text not null default 'manual' check (payment_method in ('manual','razorpay'));

create function public.reserve_publishing_checkout(workspace uuid, requested_plan text default null)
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
  if requested_plan is not null then
    insert into creator_security.campaign_access_requests(account_id,account_name,plan,price_rupees,payment_method)
    values(account.account_id,account.account_name,requested_plan,
      case when requested_plan='monthly' then account.monthly_price else account.campaign_price end,'razorpay')
    on conflict (account_id) where status='pending' do nothing;
  end if;
  select r.* into request_row from creator_security.campaign_access_requests r
    where r.account_id=account.account_id and r.status='pending';
  if not found then return null; end if;
  if request_row.payment_method='manual' then return jsonb_build_object('method','manual'); end if;
  return jsonb_build_object('method','razorpay','id',request_row.id,'plan',request_row.plan,'amount',request_row.price_rupees * 100);
end
$$;

create function public.reconcile_publishing_checkout(request_id uuid, provider_status text, amount_paise bigint, payment_id text default null)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  request_row creator_security.campaign_access_requests%rowtype;
begin
  select r.* into request_row from creator_security.campaign_access_requests r
    where r.id=request_id and r.payment_method='razorpay' for update;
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

-- Keep the manual queue usable without letting its approval action override an online order.
create or replace function public.list_campaign_access_requests()
returns table(id uuid, account_name text, plan text, price_rupees integer, requested_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return query select r.id,r.account_name,r.plan,r.price_rupees,r.requested_at
    from creator_security.campaign_access_requests r where r.status='pending' and r.payment_method='manual'
    order by r.requested_at,r.id;
end
$$;

create function creator_security.guard_online_publishing_request()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.payment_method='razorpay' and new.status is distinct from old.status and auth.uid() is not null then
    raise exception 'Online publishing payments must be reconciled by Razorpay';
  end if;
  return new;
end
$$;

create trigger guard_online_publishing_request before update on creator_security.campaign_access_requests
for each row execute function creator_security.guard_online_publishing_request();

revoke all on function public.reserve_publishing_checkout(uuid,text), public.reconcile_publishing_checkout(uuid,text,bigint,text),
  creator_security.guard_online_publishing_request() from public, anon, authenticated;
grant execute on function public.reserve_publishing_checkout(uuid,text) to authenticated;
grant execute on function public.reconcile_publishing_checkout(uuid,text,bigint,text) to service_role;
