-- Recording a payout distribution now marks the creator as paid, so every screen
-- (creator list, creator detail, brand CRM, admin) shows the same status.

create or replace function public.distribute_campaign_checkout(target uuid, applications uuid[])
returns integer language plpgsql security definer set search_path to ''
as $function$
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
  if exists (
    select 1 from unnest(applications) x(id)
    cross join lateral (
      select r.allocations from public.campaign_checkout_receipts r
      where r.campaign_id=target and r.confirmed_at is not null and x.id=any(r.application_ids)
      order by r.confirmed_at,r.order_id limit 1
    ) f
    where (f.allocations->x.id::text->>'net_paise') is null
      and not exists (select 1 from public.campaign_checkout_distributions d where d.application_id=x.id)
  ) then
    raise exception 'A selected creator is missing a verified net payout amount';
  end if;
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

  update public.campaign_influencers set status='paid', funding_status='settled'
  where campaign_id=target and id=any(applications) and status='completed';
  return inserted_count;
end
$function$;

-- Backfill: creators whose payout was already distributed but still show "completed".
update public.campaign_influencers a set status='paid', funding_status='settled'
where a.status='completed'
  and exists (select 1 from public.campaign_checkout_distributions d where d.application_id=a.id);
