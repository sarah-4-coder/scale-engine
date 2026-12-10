-- Existing pilot memberships are creator opt-ins. Business eligibility follows the trusted role table.
alter table public.creator_notification_testers add column creator_pilot boolean not null default true;
alter table public.creator_notification_testers alter column creator_pilot set default false;

create function creator_security.sync_business_delivery(account uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.user_roles where user_id=account and role in ('admin','brand','agency')) then
    insert into public.creator_notification_testers(user_id,email,sms,creator_pilot)
      select id,case when email_confirmed_at is not null then email end,
        case when phone_confirmed_at is not null and phone ~ '^\+?[1-9][0-9]{7,14}$' then '+'||ltrim(phone,'+') end,false
      from auth.users where id=account
    on conflict(user_id) do update set email=excluded.email,sms=excluded.sms
      where not creator_notification_testers.creator_pilot;
  else
    delete from public.creator_notification_testers where user_id=account and not creator_pilot;
  end if;
end $$;
revoke all on function creator_security.sync_business_delivery(uuid) from public,anon,authenticated;
select creator_security.sync_business_delivery(user_id) from public.user_roles where role in ('admin','brand','agency');

create function creator_security.notify_admin_group(kind text,subject text,body text,meta jsonb) returns void
language sql set search_path='' as $$
  insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
  select user_id,'admin',kind,subject,body,meta,false from public.user_roles
  where role='admin' and user_id is distinct from auth.uid()
$$;
create function creator_security.notice_role_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op<>'INSERT' then perform creator_security.sync_business_delivery(old.user_id); end if;
  if tg_op<>'DELETE' then perform creator_security.sync_business_delivery(new.user_id); end if;
  if tg_op='INSERT' and new.role in ('brand','agency','influencer') then
    perform creator_security.notify_admin_group('account_registered','New '||new.role::text||' registration',
      coalesce((select coalesce(nullif(raw_user_meta_data->>'full_name',''),email) from auth.users where id=new.user_id),'New account'),
      jsonb_build_object('account_role',new.role,'account_id',new.user_id));
  end if;
  return null;
end $$;
create trigger notice_role_change after insert or update or delete on public.user_roles for each row execute function creator_security.notice_role_change();
create function creator_security.refresh_notice_contact() returns trigger language plpgsql security definer set search_path='' as $$
begin perform creator_security.sync_business_delivery(new.id); return null; end $$;
create trigger refresh_notice_contact after update of email,email_confirmed_at,phone,phone_confirmed_at on auth.users for each row execute function creator_security.refresh_notice_contact();

create function creator_security.limit_notice_recipient() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.role='influencer' and not exists(select 1 from public.creator_notification_testers where user_id=new.user_id and creator_pilot) then return null; end if;
  if new.role in ('admin','brand','agency','influencer') and not exists(select 1 from public.user_roles r where r.user_id=new.user_id and r.role::text=new.role) then return null; end if;
  if auth.uid() is not null then new.metadata:=coalesce(new.metadata,'{}')||jsonb_build_object('actor_id',auth.uid()); end if;
  return new;
end $$;
create trigger limit_notice_recipient before insert on public.notifications for each row execute function creator_security.limit_notice_recipient();

create or replace function public.queue_creator_pilot_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.creator_notice_delivery(user_id,notification_id,channel,device_id)
  select t.user_id,new.id,c.channel,c.device_id from public.creator_notification_testers t cross join lateral (
    select 'email' as channel,null::uuid as device_id where t.email is not null
      and not (new.role='admin' and new.type='campaign_funding_confirmed')
    union all select 'sms',null::uuid where t.sms is not null
    union all select 'push',d.id from public.creator_push_devices d where d.user_id=t.user_id
  ) c where t.user_id=new.user_id and (new.role<>'influencer' or t.creator_pilot);
  return new;
end $$;

-- A client workspace is addressed through its owning agency. It has no separate login.
create function creator_security.notice_workspace(workspace uuid,kind text,subject text,body text,meta jsonb)
returns void language sql set search_path='' as $$
  insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
  select case when b.agency_id is null then b.user_id else a.user_id end,
    case when b.agency_id is null then 'brand' else 'agency' end,kind,subject,body,
    meta||jsonb_build_object('workspace_id',b.id,'workspace_name',b.company_name),false
  from public.brand_profiles b left join public.agency_profiles a on a.id=b.agency_id where b.id=workspace
    and coalesce(a.user_id,b.user_id) is distinct from auth.uid()
$$;
create function creator_security.account_verification_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare subject text:=case when new.is_verified then 'Account verified' else 'Verification removed' end;
begin
  if tg_table_name='agency_profiles' then
    insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
    select new.user_id,'agency','account_verification',subject,new.agency_name,'{}',false where new.user_id is distinct from auth.uid();
  else
    perform creator_security.notice_workspace(new.id,'account_verification',subject,new.company_name,'{}');
  end if;
  return null;
end $$;
create trigger verification_notice after update of is_verified on public.brand_profiles for each row when(old.is_verified is distinct from new.is_verified) execute function creator_security.account_verification_notice();
create trigger verification_notice after update of is_verified on public.agency_profiles for each row when(old.is_verified is distinct from new.is_verified) execute function creator_security.account_verification_notice();

create function creator_security.campaign_change_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare meta jsonb:=jsonb_build_object('campaign_id',new.id,'workspace_id',new.brand_id);
begin
  if new.transfer_request_status is distinct from old.transfer_request_status then
    if new.transfer_request_status='pending' then perform creator_security.notify_admin_group('handover_requested','Campaign handover requested',new.name,meta);
    elsif new.transfer_request_status in ('accepted','rejected') then
      perform creator_security.notice_workspace(new.brand_id,'handover_decision','Campaign handover '||new.transfer_request_status,new.name,meta);
    end if;
  end if;
  if (new.name,new.description,new.deliverables,new.timeline,new.application_deadline,new.status) is distinct from
     (old.name,old.description,old.deliverables,old.timeline,old.application_deadline,old.status) then
    if public.has_role(auth.uid(),'admin') then
      perform creator_security.notice_workspace(new.brand_id,'campaign_updated','Admin updated your campaign',new.name,meta);
    end if;
    if old.status='active' then
      insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
      select distinct p.user_id,'influencer','campaign_updated','Campaign details updated',new.name,meta,false
      from public.campaign_influencers i join public.influencer_profiles p on p.id=i.influencer_id
      where i.campaign_id=new.id and i.status::text not in ('not_shortlisted','rejected') and p.user_id is not null and p.user_id is distinct from auth.uid();
    end if;
  end if;
  return null;
end $$;
create trigger campaign_change_notice after update on public.campaigns for each row execute function creator_security.campaign_change_notice();

create function creator_security.application_decision_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare subject text; section text:='offer';
begin
  if tg_op='INSERT' then
    if new.source is distinct from 'manual_add' then return null; end if;
    subject:='You were added to a campaign';
  elsif new.status is distinct from old.status then
    subject:=case new.status::text when 'shortlisted' then 'You were shortlisted' when 'not_shortlisted' then 'Application not selected'
      when 'rejected' then 'Application not selected' when 'accepted' then 'Campaign offer accepted' when 'approved' then 'Application approved'
      when 'completed' then 'Campaign work approved' when 'paid' then 'Campaign payout updated' when 'funded' then 'Campaign funding confirmed' end;
    if new.status::text in ('completed','paid','funded') then section:='payout'; end if;
  end if;
  if tg_op='UPDATE' and subject is null then
    if new.funding_status is distinct from old.funding_status then subject:='Campaign funding updated'; section:='payout';
    elsif new.barter_delivery_status is distinct from old.barter_delivery_status then subject:='Product delivery updated'; section:='content'; end if;
  end if;
  if subject is not null then
    insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
    select p.user_id,'influencer','application_decision',subject,c.name,jsonb_build_object('campaign_id',c.id,'application_id',new.id,'creator_section',section),false
    from public.influencer_profiles p,public.campaigns c where p.id=new.influencer_id and c.id=new.campaign_id and p.user_id is not null and p.user_id is distinct from auth.uid();
  end if;
  return null;
end $$;
create trigger application_decision_notice after insert or update on public.campaign_influencers for each row execute function creator_security.application_decision_notice();

create function creator_security.service_request_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare meta jsonb:=jsonb_build_object('request_id',new.id); kind text; title text;
begin
  if tg_op='UPDATE' and new.status is not distinct from old.status then return null; end if;
  if tg_table_name='workspace_sourcing_requests' then
    kind:='sourcing_request'; title:='Creator sourcing: '||new.status;
    if new.status in ('submitted','paid_test') then perform creator_security.notify_admin_group(kind,title,new.campaign_name,meta||jsonb_build_object('workspace_id',new.workspace_id));
    else perform creator_security.notice_workspace(new.workspace_id,kind,title,new.campaign_name,meta); end if;
  else
    kind:='publishing_request'; title:='Campaign publishing: '||new.status;
    if tg_op='INSERT' then
      if new.payment_method='manual' then perform creator_security.notify_admin_group(kind,title,new.account_name,meta); end if;
    else
      insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
      select a.user_id,'agency',kind,title,new.account_name,meta,false from public.agency_profiles a where a.id=new.account_id and a.user_id is distinct from auth.uid();
      perform creator_security.notice_workspace(new.account_id,kind,title,new.account_name,meta);
    end if;
  end if;
  return null;
end $$;
create trigger service_request_notice after insert or update of status on creator_security.workspace_sourcing_requests for each row execute function creator_security.service_request_notice();
create trigger service_request_notice after insert or update of status on creator_security.campaign_access_requests for each row execute function creator_security.service_request_notice();
revoke all on function creator_security.notice_role_change(),creator_security.refresh_notice_contact(),creator_security.limit_notice_recipient(),
  creator_security.notify_admin_group(text,text,text,jsonb),creator_security.notice_workspace(uuid,text,text,text,jsonb),
  creator_security.account_verification_notice(),creator_security.campaign_change_notice(),creator_security.application_decision_notice(),
  creator_security.service_request_notice() from public,anon,authenticated;
