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
      or (creator_security.manages_campaign(c.id)
        and c.transfer_request_status is distinct from 'pending'))
    and not exists(select 1 from public.campaign_checkout_receipts r where r.campaign_id=c.id
      and r.confirmed_at is not null and a.id=any(r.application_ids))
  group by c.id having count(*)=cardinality(applications)
$$;
