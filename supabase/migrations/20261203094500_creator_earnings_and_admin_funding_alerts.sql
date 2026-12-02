create function public.read_my_checkout_distributions()
returns table(application_id uuid, net_paise bigint)
language sql stable security definer set search_path=''
as $$
  select a.id, (r.allocations->a.id::text->>'net_paise')::bigint
  from public.campaign_checkout_distributions d
  join public.campaign_checkout_receipts r on r.order_id=d.order_id
  join public.campaign_influencers a on a.id=d.application_id
  join public.influencer_profiles p on p.id=a.influencer_id
  where p.user_id=auth.uid()
$$;
revoke all on function public.read_my_checkout_distributions() from public, anon;
grant execute on function public.read_my_checkout_distributions() to authenticated;

create policy "Creators receive their checkout dashboard updates"
on realtime.messages for select to authenticated
using (extension='broadcast' and realtime.topic()='creator-checkout:' || (select auth.uid())::text);

create function creator_security.publish_creator_checkout_distributions() returns trigger
language plpgsql security definer set search_path=''
as $$
declare recipient uuid;
begin
  for recipient in
    select distinct p.user_id from inserted_distributions d
    join public.campaign_influencers a on a.id=d.application_id
    join public.influencer_profiles p on p.id=a.influencer_id
    where p.user_id is not null
  loop
    perform realtime.send('{}'::jsonb, 'changed', 'creator-checkout:' || recipient::text, true);
  end loop;
  return null;
end
$$;
revoke all on function creator_security.publish_creator_checkout_distributions() from public, anon, authenticated;

create trigger publish_creator_checkout_distributions
after insert on public.campaign_checkout_distributions
referencing new table as inserted_distributions
for each statement execute function creator_security.publish_creator_checkout_distributions();

create function creator_security.notify_admins_of_checkout_funding() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if not (public.has_role(new.payer_id,'brand'::public.app_role)
       or public.has_role(new.payer_id,'agency'::public.app_role)) then return null; end if;

  with alerts as (
    insert into public.notifications(user_id, role, type, title, message, metadata, is_read)
    select distinct u.user_id,'admin','campaign_funding_confirmed','Campaign funding received',
      c.name || ' received ₹' || to_char(new.amount_paise / 100.0, 'FM999999999990.00')
        || ' from ' || coalesce(g.agency_name,b.company_name,'the campaign workspace') || '.',
      jsonb_build_object('campaign_id',c.id),false
    from public.user_roles u cross join public.campaigns c
    join public.brand_profiles b on b.id=c.brand_id
    left join public.agency_profiles g on g.id=b.agency_id and g.user_id=new.payer_id
    where u.role='admin' and c.id=new.campaign_id
    returning id
  )
  insert into public.notification_email_outbox(notification_id) select id from alerts
  on conflict do nothing;
  return null;
end
$$;
revoke all on function creator_security.notify_admins_of_checkout_funding() from public, anon, authenticated;

create trigger notify_admins_of_checkout_funding
after update of confirmed_at on public.campaign_checkout_receipts
for each row when (old.confirmed_at is null and new.confirmed_at is not null)
execute function creator_security.notify_admins_of_checkout_funding();

create function public.claim_admin_funding_emails()
returns table(notification_id uuid, attempt integer, email text, subject text, body text)
language sql security definer set search_path=''
as $$
  with batch as (
    select o.notification_id from public.notification_email_outbox o
    join public.notifications n on n.id=o.notification_id
    where o.sent_at is null and o.failed_at is null and o.available_at <= now()
      and n.role='admin' and n.type='campaign_funding_confirmed'
      and public.has_role(n.user_id,'admin'::public.app_role)
    order by o.available_at,o.notification_id
    limit 5 for update of o skip locked
  ), claimed as (
    update public.notification_email_outbox o
    set attempts=o.attempts+1, available_at=now()+interval '10 minutes'
    from batch where o.notification_id=batch.notification_id
    returning o.notification_id,o.attempts
  )
  select claimed.notification_id,claimed.attempts,
    case when u.email_confirmed_at is not null then u.email end,n.title,
    n.message || E'\\n\\nReview payouts: https://platform.dotfluence.in/admin/campaigns/' || (n.metadata->>'campaign_id') || '?tab=payouts'
  from claimed join public.notifications n on n.id=claimed.notification_id
  join auth.users u on u.id=n.user_id
$$;
revoke all on function public.claim_admin_funding_emails() from public, anon, authenticated;
grant execute on function public.claim_admin_funding_emails() to service_role;
