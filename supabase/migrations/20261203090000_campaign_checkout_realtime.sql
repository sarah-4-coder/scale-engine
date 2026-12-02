create function creator_security.can_receive_checkout_update(topic text) returns boolean
language plpgsql stable security definer set search_path=''
as $$
declare target uuid;
begin
  if auth.uid() is null or topic is null then return false; end if;
  if topic='campaign-checkout:admin' then
    return public.has_role(auth.uid(),'admin'::public.app_role);
  end if;
  if topic !~ '^campaign-checkout:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  target := split_part(topic, ':', 2)::uuid;
  return public.has_role(auth.uid(),'admin'::public.app_role)
    or creator_security.manages_campaign(target)
    or exists (
      select 1 from public.campaign_influencers a
      join public.influencer_profiles p on p.id=a.influencer_id
      where a.campaign_id=target and p.user_id=auth.uid()
    );
end
$$;
revoke all on function creator_security.can_receive_checkout_update(text) from public, anon;
grant execute on function creator_security.can_receive_checkout_update(text) to authenticated;

create policy "Read authorized campaign checkout updates"
on realtime.messages for select to authenticated
using (extension='broadcast' and creator_security.can_receive_checkout_update(realtime.topic()));

create function creator_security.publish_checkout_update(target uuid) returns void
language plpgsql security definer set search_path=''
as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'campaign-checkout:' || target::text, true);
  perform realtime.send('{}'::jsonb, 'changed', 'campaign-checkout:admin', true);
end
$$;

create function creator_security.publish_checkout_funding() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  perform creator_security.publish_checkout_update(new.campaign_id);
  return null;
end
$$;

create function creator_security.publish_checkout_distributions() returns trigger
language plpgsql security definer set search_path=''
as $$
declare target uuid;
begin
  for target in
    select distinct a.campaign_id from inserted_distributions d
    join public.campaign_influencers a on a.id=d.application_id
  loop
    perform creator_security.publish_checkout_update(target);
  end loop;
  return null;
end
$$;

revoke all on function creator_security.publish_checkout_update(uuid),
  creator_security.publish_checkout_funding(),
  creator_security.publish_checkout_distributions() from public, anon, authenticated;

create trigger publish_campaign_checkout_funding
after update of confirmed_at on public.campaign_checkout_receipts
for each row when (old.confirmed_at is null and new.confirmed_at is not null)
execute function creator_security.publish_checkout_funding();

create trigger publish_campaign_checkout_distributions
after insert on public.campaign_checkout_distributions
referencing new table as inserted_distributions
for each statement execute function creator_security.publish_checkout_distributions();
