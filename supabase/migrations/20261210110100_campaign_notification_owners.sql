-- Creator actions reach the owning workspace and, for managed work, its assigned admin.
create or replace function public.notify_workspace_campaign_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.campaigns%rowtype; subject text; actor uuid; m jsonb;
begin
  if tg_op='DELETE' then
    select user_id into actor from public.influencer_profiles where id=old.influencer_id;
    select * into c from public.campaigns where id=old.campaign_id;
    subject:='Creator withdrew their application';
  else
    select user_id into actor from public.influencer_profiles where id=new.influencer_id;
    select * into c from public.campaigns where id=new.campaign_id;
    if tg_op='INSERT' then
      if new.status='applied' and new.source is distinct from 'manual_add' then subject:='New campaign application'; end if;
    elsif new.contract_signed and old.contract_signed is distinct from true then subject:='Creator signed an agreement';
    elsif new.barter_contract_signed and old.barter_contract_signed is distinct from true then subject:='Creator signed the barter agreement';
    elsif new.barter_delivery_status='received' and old.barter_delivery_status is distinct from 'received' then subject:='Creator confirmed product delivery';
    elsif new.status is distinct from old.status then
      subject:=case new.status when 'accepted' then 'Creator accepted a campaign offer' when 'influencer_negotiated' then 'Creator requested a new rate' when 'content_posted' then 'Creator submitted content' end;
    end if;
  end if;
  if subject is null or actor is null or actor is distinct from auth.uid() then return null; end if;
  m:=jsonb_build_object('campaign_id',c.id,'workspace_id',c.brand_id);
  perform creator_security.notice_workspace(c.brand_id,'workspace_campaign_activity',subject,c.name,m);
  if c.admin_user_id is not null and public.has_role(c.admin_user_id,'admin') then
    insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
    values(c.admin_user_id,'admin','admin_campaign_activity',subject,c.name,m,false);
  elsif c.managed_by_dotfluence then perform creator_security.notify_admin_group('admin_campaign_activity',subject,c.name,m); end if;
  return null;
end $$;
drop trigger notify_campaign_admin_activity on public.campaign_influencers;
drop trigger notify_workspace_campaign_activity on public.campaign_influencers;
create trigger notify_workspace_campaign_activity after insert or delete or update of status,contract_signed,barter_contract_signed,barter_delivery_status on public.campaign_influencers for each row execute function public.notify_workspace_campaign_activity();

create function creator_security.distribution_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.campaigns%rowtype; recipient uuid; m jsonb;
begin
  select campaign.* into strict c from public.campaigns campaign join public.campaign_influencers i on i.campaign_id=campaign.id where i.id=new.application_id;
  select p.user_id into recipient from public.influencer_profiles p join public.campaign_influencers i on i.influencer_id=p.id where i.id=new.application_id;
  m:=jsonb_build_object('campaign_id',c.id,'application_id',new.application_id,'creator_section','payout');
  if recipient is not null then insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
    values(recipient,'influencer','creator_distribution','Creator payout recorded',c.name,m,false); end if;
  perform creator_security.notice_workspace(c.brand_id,'workspace_distribution','Creator payout recorded',c.name,m);
  return null;
end $$;
create trigger distribution_notice after insert on public.campaign_checkout_distributions for each row execute function creator_security.distribution_notice();
create function creator_security.campaign_owner_publication_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='active' and (tg_op='INSERT' or old.status is distinct from 'active') and public.has_role(auth.uid(),'admin') then
    perform creator_security.notice_workspace(new.brand_id,'campaign_published','Admin published your campaign',new.name,jsonb_build_object('campaign_id',new.id));
  end if;
  return null;
end $$;
create trigger campaign_owner_publication after insert or update of status on public.campaigns for each row execute function creator_security.campaign_owner_publication_notice();
revoke all on function creator_security.distribution_notice(),creator_security.campaign_owner_publication_notice() from public,anon,authenticated;
