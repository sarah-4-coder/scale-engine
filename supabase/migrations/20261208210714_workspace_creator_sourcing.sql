create table creator_security.workspace_sourcing_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.brand_profiles(id) on delete cascade,
  requested_by uuid not null,
  campaign_name text not null check (char_length(campaign_name) between 1 and 120),
  brief text not null check (char_length(brief) between 1 and 2500),
  category text not null check (char_length(category) between 1 and 120),
  market text not null check (char_length(market) between 1 and 160),
  budget_rupees integer not null check (budget_rupees between 1 and 100000000),
  creator_count integer not null check (creator_count between 1 and 50),
  needed_by date not null,
  status text not null default 'submitted' check (status in ('submitted','quoted','paid_test','delivered')),
  fee_rupees integer check (fee_rupees between 1 and 1000000),
  quote_count integer check (quote_count between 1 and 50),
  delivery_by date,
  quote_notes text check (char_length(quote_notes) <= 1000),
  checkout_ref uuid unique,
  test_payment_id text unique,
  shortlist jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index workspace_sourcing_requests_by_workspace on creator_security.workspace_sourcing_requests(workspace_id, created_at desc);
alter table creator_security.workspace_sourcing_requests enable row level security;
revoke all on creator_security.workspace_sourcing_requests from public, anon, authenticated;

create function public.read_workspace_sourcing(workspace uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare is_admin boolean := auth.uid() is not null and public.has_role(auth.uid(),'admin'::public.app_role);
begin
  if (workspace is null and not is_admin)
      or (workspace is not null and not (is_admin or creator_security.manages_campaign_workspace(workspace))) then
    raise exception 'Workspace access required' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) - 'requested_by' - 'checkout_ref' order by r.created_at desc, r.id),'[]'::jsonb)
    from (select q.*, b.company_name as workspace_name from creator_security.workspace_sourcing_requests q
      join public.brand_profiles b on b.id=q.workspace_id where workspace is null or q.workspace_id=workspace) r
  );
end
$$;

create function public.submit_workspace_sourcing(workspace uuid, request jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare new_id uuid;
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode='42501';
  end if;
  if (request->>'needed_by')::date < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Choose a current or future shortlist deadline';
  end if;
  insert into creator_security.workspace_sourcing_requests
    (workspace_id,requested_by,campaign_name,brief,category,market,budget_rupees,creator_count,needed_by)
  values (workspace,auth.uid(),btrim(request->>'campaign_name'),btrim(request->>'brief'),btrim(request->>'category'),
    btrim(request->>'market'),(request->>'budget_rupees')::integer,(request->>'creator_count')::integer,(request->>'needed_by')::date)
  returning id into new_id;
  return new_id;
end
$$;

create function public.admin_update_workspace_sourcing(target uuid, action text, details jsonb)
returns void language plpgsql security definer set search_path=''
as $$
declare
  item creator_security.workspace_sourcing_requests%rowtype;
  shortlist_rows jsonb;
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  select * into strict item from creator_security.workspace_sourcing_requests where id=target for update;
  if action='quote' and item.status in ('submitted','quoted') and item.checkout_ref is null then
    if (details->>'fee_rupees')::integer is null or (details->>'quote_count')::integer is null
        or (details->>'delivery_by')::date is null
        or (details->>'delivery_by')::date < (now() at time zone 'Asia/Kolkata')::date then
      raise exception 'Enter a fee, shortlist size and current or future delivery date';
    end if;
    update creator_security.workspace_sourcing_requests
      set status='quoted', fee_rupees=(details->>'fee_rupees')::integer, quote_count=(details->>'quote_count')::integer,
        delivery_by=(details->>'delivery_by')::date, quote_notes=nullif(btrim(details->>'notes'),'')
      where id=target;
  elsif action='deliver' and item.status='paid_test' then
    if jsonb_typeof(details->'creators') is distinct from 'array'
        or jsonb_array_length(details->'creators') is distinct from item.quote_count then
      raise exception 'Provide the quoted number of creators';
    end if;

    with submitted as (
      select lower(regexp_replace(btrim(row->>'handle'),'^@','')) as handle,
        nullif(btrim(row->>'note'),'') as note, ordinal
      from jsonb_array_elements(details->'creators') with ordinality as item_row(row,ordinal)
    ), matched as (
      select p.id, p.full_name, p.instagram_handle, s.note, s.ordinal
      from submitted s join public.influencer_profiles p
        on lower(regexp_replace(btrim(p.instagram_handle),'^@',''))=s.handle
      where p.user_id is not null and p.is_blocked is not true and p.is_private is false
        and char_length(s.note) between 1 and 500
    )
    select jsonb_agg(jsonb_build_object('id',id,'name',full_name,'handle',instagram_handle,'note',note) order by ordinal)
      into shortlist_rows from matched
      having count(*)=item.quote_count and count(distinct id)=item.quote_count and count(distinct ordinal)=item.quote_count;

    if shortlist_rows is null then raise exception 'Use distinct, eligible creator handles and add a fit note for each'; end if;
    update creator_security.workspace_sourcing_requests set shortlist=shortlist_rows,status='delivered' where id=target;
  else
    raise exception 'This request is no longer at that step';
  end if;
end
$$;

create function public.reserve_sourcing_test_checkout(target uuid, start_checkout boolean default false)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare item creator_security.workspace_sourcing_requests%rowtype;
begin
  select * into strict item from creator_security.workspace_sourcing_requests where id=target for update;
  if not creator_security.manages_campaign_workspace(item.workspace_id) then
    raise exception 'Workspace access required' using errcode='42501';
  end if;
  if item.status='quoted' and item.checkout_ref is null and start_checkout then
    update creator_security.workspace_sourcing_requests set checkout_ref=gen_random_uuid() where id=target returning * into item;
  end if;
  return jsonb_build_object('status',item.status,'reference',item.checkout_ref,'amount',item.fee_rupees*100);
end
$$;

create function public.reconcile_sourcing_test_checkout(target uuid, reference uuid, amount bigint, provider_status text, payment text default null)
returns boolean language plpgsql security definer set search_path=''
as $$
declare item creator_security.workspace_sourcing_requests%rowtype;
begin
  select * into strict item from creator_security.workspace_sourcing_requests where id=target for update;
  if reference is null or reference is distinct from item.checkout_ref or amount is distinct from item.fee_rupees::bigint*100 then
    return false;
  end if;
  if item.status in ('paid_test','delivered') then return item.test_payment_id=payment; end if;
  if item.status <> 'quoted' then return false; end if;
  if provider_status in ('expired','cancelled') then
    update creator_security.workspace_sourcing_requests set checkout_ref=null where id=target;
    return false;
  end if;
  if provider_status is distinct from 'paid' or payment is null or payment !~ '^pay_[A-Za-z0-9]+$' then
    return false;
  end if;
  update creator_security.workspace_sourcing_requests set status='paid_test',test_payment_id=payment where id=target;
  return true;
end
$$;

revoke all on function public.read_workspace_sourcing(uuid), public.submit_workspace_sourcing(uuid,jsonb),
  public.admin_update_workspace_sourcing(uuid,text,jsonb), public.reserve_sourcing_test_checkout(uuid,boolean),
  public.reconcile_sourcing_test_checkout(uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.read_workspace_sourcing(uuid), public.submit_workspace_sourcing(uuid,jsonb),
  public.admin_update_workspace_sourcing(uuid,text,jsonb), public.reserve_sourcing_test_checkout(uuid,boolean) to authenticated;
grant execute on function public.reconcile_sourcing_test_checkout(uuid,uuid,bigint,text,text) to service_role;
