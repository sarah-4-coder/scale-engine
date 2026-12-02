alter table public.campaign_checkout_receipts add column if not exists allocations jsonb;

create table public.campaign_checkout_distributions (
  application_id uuid primary key references public.campaign_influencers(id),
  order_id text not null references public.campaign_checkout_receipts(order_id),
  distributed_by uuid not null references auth.users(id),
  distributed_at timestamptz not null default now()
);
alter table public.campaign_checkout_distributions enable row level security;
revoke all on public.campaign_checkout_distributions from public, anon, authenticated;

create function public.read_campaign_checkout_status(target uuid default null) returns jsonb
language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)
  from (
    select distinct on (a.id) a.id as application_id, r.campaign_id, c.name as campaign_name,
      p.full_name as creator_name, r.confirmed_at as funded_at, d.distributed_at,
      c.payout_delay_days,
      case when scope.finance then r.order_id end as order_id,
      case when scope.finance then r.payment_id end as payment_id,
      case when scope.finance then r.amount_paise end as checkout_paise,
      case when scope.finance then case when r.payer_id=b.user_id then b.company_name
           when r.payer_id=g.user_id then g.agency_name end end as payer_name,
      (r.allocations->a.id::text->>'gross_paise')::bigint as gross_paise,
      case when scope.finance then (r.allocations->a.id::text->>'fee_paise')::bigint end as fee_paise,
      (r.allocations->a.id::text->>'net_paise')::bigint as net_paise
    from public.campaign_checkout_receipts r
    join public.campaigns c on c.id=r.campaign_id
    join public.brand_profiles b on b.id=c.brand_id
    left join public.agency_profiles g on g.id=b.agency_id
    join public.campaign_influencers a on a.campaign_id=c.id and a.id=any(r.application_ids)
    join public.influencer_profiles p on p.id=a.influencer_id
    left join public.campaign_checkout_distributions d on d.application_id=a.id
    cross join lateral (select public.has_role(auth.uid(),'admin'::public.app_role) or creator_security.manages_campaign(c.id) as finance) scope
    where r.confirmed_at is not null and auth.uid() is not null
      and (public.has_role(auth.uid(),'admin'::public.app_role)
        and (target is null or target=c.id)
        or target=c.id and (creator_security.manages_campaign(c.id) or p.user_id=auth.uid()))
    order by a.id, (r.order_id=d.order_id) desc nulls last, r.confirmed_at, r.order_id
  ) q
$$;

create function public.distribute_campaign_checkout(target uuid, applications uuid[]) returns integer
language plpgsql security definer set search_path=''
as $$
declare selected_count integer; inserted_count integer;
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Only administrators can distribute creator payouts' using errcode='42501';
  end if;
  if coalesce(cardinality(applications),0) not between 1 and 500
    or cardinality(applications)<>(select count(distinct x.id) from unnest(applications) x(id)) then
    raise exception 'Select between 1 and 500 distinct creators';
  end if;
  perform 1 from public.campaigns where id=target for update;
  select count(*) into selected_count from public.campaign_influencers a
  where a.campaign_id=target and a.id=any(applications)
    and (a.status='completed' and coalesce(a.funding_status,'unfunded')<>'settled'
      or exists(select 1 from public.campaign_checkout_distributions d where d.application_id=a.id))
    and exists(select 1 from public.campaign_checkout_receipts r where r.campaign_id=target
      and a.id=any(r.application_ids) and r.confirmed_at is not null);
  if selected_count<>cardinality(applications) then raise exception 'Some selected creators are no longer eligible for distribution'; end if;
  insert into public.campaign_checkout_distributions(application_id,order_id,distributed_by)
  select x.id,f.order_id,auth.uid()
  from unnest(applications) x(id)
  cross join lateral (
    select r.order_id from public.campaign_checkout_receipts r
    where r.campaign_id=target and r.confirmed_at is not null and x.id=any(r.application_ids)
    order by r.confirmed_at,r.order_id limit 1
  ) f
  on conflict(application_id) do nothing;
  get diagnostics inserted_count=row_count;
  return inserted_count;
end
$$;

revoke all on function public.read_campaign_checkout_status(uuid),public.distribute_campaign_checkout(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.read_campaign_checkout_status(uuid),public.distribute_campaign_checkout(uuid,uuid[]) to authenticated;

create or replace function public.quote_campaign_checkout(applications uuid[]) returns jsonb
language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('campaign_id',c.id,'amount_paise',
    sum((amount.gross + amount.fee) * 100), 'allocations',
    jsonb_object_agg(a.id::text,jsonb_build_object('gross_paise',amount.gross * 100,'fee_paise',amount.fee * 100,
       'net_paise',case when a.net_payout between 0 and amount.gross then a.net_payout * 100 end)))
  from public.campaign_influencers a join public.campaigns c on c.id=a.campaign_id
  cross join lateral (select coalesce(a.final_payout,c.base_payout)::bigint as gross,
    coalesce(a.platform_fee_amount,round(coalesce(a.final_payout,c.base_payout) * coalesce(c.platform_fee_percent,case when c.managed_by_dotfluence then 17 else 7 end)/100.0)) as fee) amount
  where auth.uid() is not null and cardinality(applications) between 1 and 500 and a.id=any(applications)
    and c.type='paid' and a.status='completed' and coalesce(a.funding_status,'unfunded')='unfunded'
    and coalesce(a.final_payout,c.base_payout)>0
    and (public.has_role(auth.uid(),'admin'::public.app_role)
      or (creator_security.manages_campaign(c.id) and c.managed_by_dotfluence is not true
        and c.transfer_request_status is distinct from 'pending'))
    and not exists(select 1 from public.campaign_checkout_receipts r where r.campaign_id=c.id
      and r.confirmed_at is not null and a.id=any(r.application_ids))
  group by c.id having count(*)=cardinality(applications)
$$;
