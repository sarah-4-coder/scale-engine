create table public.campaign_checkout_receipts (
  order_id text primary key,
  payer_id uuid not null references auth.users(id),
  campaign_id uuid not null references public.campaigns(id),
  application_ids uuid[] not null,
  amount_paise bigint not null check (amount_paise > 0),
  payment_id text unique,
  confirmed_at timestamptz
);
alter table public.campaign_checkout_receipts enable row level security;
revoke all on public.campaign_checkout_receipts from public, anon, authenticated;
grant select,insert,update on public.campaign_checkout_receipts to service_role;
create index on public.campaign_checkout_receipts(campaign_id) where confirmed_at is not null;

create function public.quote_campaign_checkout(applications uuid[]) returns jsonb
language sql stable security definer set search_path=''
as $$
  select jsonb_build_object('campaign_id',c.id,'amount_paise',
    sum(coalesce(a.final_payout,c.base_payout)::bigint + coalesce(a.platform_fee_amount,round(coalesce(a.final_payout,c.base_payout) * coalesce(c.platform_fee_percent,case when c.managed_by_dotfluence then 17 else 7 end)/100.0))) * 100)
  from public.campaign_influencers a join public.campaigns c on c.id=a.campaign_id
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

create function public.read_campaign_checkout_paid(target uuid) returns uuid[]
language sql stable security definer set search_path=''
as $$
  select coalesce(array_agg(distinct a.id),array[]::uuid[])
  from public.campaign_checkout_receipts r
  join public.campaign_influencers a on a.campaign_id=target and a.id=any(r.application_ids)
  join public.influencer_profiles creator on creator.id=a.influencer_id
  where r.campaign_id=target and r.confirmed_at is not null and auth.uid() is not null
    and (creator.user_id=auth.uid() or creator_security.manages_campaign(target)
      or public.has_role(auth.uid(),'admin'::public.app_role))
$$;
revoke all on function public.quote_campaign_checkout(uuid[]),public.read_campaign_checkout_paid(uuid) from public,anon,authenticated;
grant execute on function public.quote_campaign_checkout(uuid[]),public.read_campaign_checkout_paid(uuid) to authenticated;
