create function creator_security.checkout_creator_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
  select p.user_id,'influencer','creator_funding_confirmed','Your campaign payment is funded',c.name,
    jsonb_build_object('campaign_id',c.id,'application_id',i.id,'creator_section','payout','actor_id',new.payer_id),false
  from public.campaign_influencers i join public.campaigns c on c.id=i.campaign_id
  join public.influencer_profiles p on p.id=i.influencer_id
  where c.id=new.campaign_id and i.id=any(new.application_ids) and p.user_id is not null;
  return null;
end $$;
create trigger checkout_creator_notice after update of confirmed_at on public.campaign_checkout_receipts for each row
when(old.confirmed_at is null and new.confirmed_at is not null) execute function creator_security.checkout_creator_notice();

create function creator_security.limit_whatsapp_pilot() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.creator_notification_testers where user_id=new.recipient_id and creator_pilot) then return new; end if;
  return null;
end $$;
create trigger limit_whatsapp_pilot before insert on public.campaign_whatsapp_outreach for each row execute function creator_security.limit_whatsapp_pilot();
revoke all on function creator_security.checkout_creator_notice(),creator_security.limit_whatsapp_pilot() from public,anon,authenticated;
