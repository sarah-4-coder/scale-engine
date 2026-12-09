create table creator_security.creator_introductions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  workspace_id uuid not null references public.brand_profiles(id) on delete cascade,
  creator_id uuid not null references public.influencer_profiles(id) on delete cascade,
  creator_user_id uuid not null references auth.users(id) on delete cascade,
  buyer_user_id uuid not null references auth.users(id) on delete cascade,
  buyer_role public.app_role not null check (buyer_role in ('agency','brand')),
  brief text not null check (char_length(brief) between 1 and 1500),
  fee_rupees integer not null default 299 check (fee_rupees > 0),
  status text not null default 'requested' check (status in ('requested','accepted','declined','open_test')),
  checkout_ref uuid unique,
  test_payment_id text unique,
  created_at timestamptz not null default now(),
  unique(campaign_id,creator_id)
);

create table creator_security.creator_introduction_messages (
  id uuid primary key default gen_random_uuid(),
  introduction_id uuid not null references creator_security.creator_introductions(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1500),
  created_at timestamptz not null default now()
);

create index creator_intro_workspace_recent on creator_security.creator_introductions(workspace_id,created_at desc);
create index creator_intro_inbox_recent on creator_security.creator_introductions(creator_user_id,created_at desc);
create index creator_intro_messages_recent on creator_security.creator_introduction_messages(introduction_id,created_at desc,id);
alter table creator_security.creator_introductions enable row level security;
alter table creator_security.creator_introduction_messages enable row level security;
revoke all on creator_security.creator_introductions,creator_security.creator_introduction_messages from public,anon,authenticated;

create function public.creator_introduction_fee() returns integer
language sql immutable set search_path='' as $$select 299$$;

create function public.request_creator_introduction(campaign uuid, creator uuid, message text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  brand uuid;
  creator_user uuid;
  buyer public.app_role;
  intro uuid;
begin
  select c.brand_id into brand from public.campaigns c where c.id=campaign and c.status='active'
    and c.managed_by_dotfluence is not true and c.transfer_request_status is distinct from 'pending';
  if brand is null or not creator_security.manages_campaign_workspace(brand) then
    raise exception 'Choose an active campaign you manage' using errcode='42501';
  end if;
  select p.user_id into creator_user from public.influencer_profiles p where p.id=creator
    and p.is_private is false and p.is_blocked is not true;
  if creator_user is null or creator_user=auth.uid() then raise exception 'This creator is unavailable'; end if;
  buyer := case when public.has_role(auth.uid(),'agency'::public.app_role) then 'agency'::public.app_role else 'brand'::public.app_role end;
  insert into creator_security.creator_introductions
    (campaign_id,workspace_id,creator_id,creator_user_id,buyer_user_id,buyer_role,brief,fee_rupees)
  values (campaign,brand,creator,creator_user,auth.uid(),buyer,btrim(message),public.creator_introduction_fee())
  on conflict(campaign_id,creator_id) do nothing returning id into intro;
  if intro is null then
    select id into intro from creator_security.creator_introductions where campaign_id=campaign and creator_id=creator;
    return intro;
  end if;
  insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
  values(creator_user,'influencer','creator_introduction','New introduction request',
    'A workspace would like to discuss a campaign with you.',jsonb_build_object('introduction_id',intro),false);
  return intro;
end
$$;

create function public.read_creator_introductions(workspace uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or (workspace is not null and not creator_security.manages_campaign_workspace(workspace)) then
    raise exception 'Introduction access required' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]'::jsonb)
    from (
      select i.id,i.workspace_id,i.brief,i.fee_rupees,i.status,i.created_at,i.test_payment_id,
        p.full_name as creator_name,p.instagram_handle,b.company_name,c.name as campaign_name
      from creator_security.creator_introductions i
      join public.influencer_profiles p on p.id=i.creator_id
      join public.brand_profiles b on b.id=i.workspace_id
      join public.campaigns c on c.id=i.campaign_id
      where (workspace is null and i.creator_user_id=auth.uid()) or i.workspace_id=workspace
    ) q
  );
end
$$;

create function public.respond_creator_introduction(target uuid, accepted boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare item creator_security.creator_introductions%rowtype;
begin
  if auth.uid() is null or accepted is null then raise exception 'Introduction access required' using errcode='42501'; end if;
  update creator_security.creator_introductions i
    set status=case when accepted then 'accepted' else 'declined' end
    where i.id=target and i.creator_user_id=auth.uid() and i.status='requested'
    returning * into item;
  if not found then raise exception 'This request can no longer be answered'; end if;
  insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
  values(item.buyer_user_id,item.buyer_role,'creator_introduction',
    case when accepted then 'Creator accepted your introduction' else 'Creator declined your introduction' end,
    case when accepted then 'You can now open test checkout.' else 'This creator declined the campaign introduction.' end,
    jsonb_build_object('introduction_id',item.id,'workspace_id',item.workspace_id),false);
end
$$;

create function public.reserve_introduction_test_checkout(target uuid,start_checkout boolean default false)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare item creator_security.creator_introductions%rowtype;
begin
  select * into strict item from creator_security.creator_introductions where id=target for update;
  if not creator_security.manages_campaign_workspace(item.workspace_id) then
    raise exception 'Workspace access required' using errcode='42501';
  end if;
  if item.status='accepted' and item.checkout_ref is null and start_checkout then
    update creator_security.creator_introductions set checkout_ref=gen_random_uuid()
      where id=target returning * into item;
  end if;
  return jsonb_build_object('status',case item.status when 'accepted' then 'quoted' when 'open_test' then 'paid_test' else item.status end,
    'reference',item.checkout_ref,'amount',item.fee_rupees * 100);
end
$$;

create function public.reconcile_introduction_test_checkout(target uuid,reference uuid,amount bigint,provider_status text,payment text default null)
returns boolean language plpgsql security definer set search_path=''
as $$
declare item creator_security.creator_introductions%rowtype;
begin
  select * into strict item from creator_security.creator_introductions where id=target for update;
  if reference is null or reference is distinct from item.checkout_ref or amount is distinct from item.fee_rupees::bigint*100 then return false; end if;
  if item.status='open_test' then return item.test_payment_id=payment; end if;
  if item.status<>'accepted' then return false; end if;
  if provider_status in ('expired','cancelled') then
    update creator_security.creator_introductions set checkout_ref=null where id=target;
    return false;
  end if;
  if provider_status is distinct from 'paid' or payment is null or payment !~ '^pay_[A-Za-z0-9]+$' then return false; end if;
  update creator_security.creator_introductions set status='open_test',test_payment_id=payment where id=target;
  insert into public.notifications(user_id,role,type,title,message,metadata,is_read)
  values(item.creator_user_id,'influencer','creator_introduction','Introduction conversation ready',
    'You can now reply in Dotfluence.',jsonb_build_object('introduction_id',item.id),false);
  return true;
end
$$;

create function creator_security.open_introduction(target uuid)
returns boolean language sql stable set search_path=''
as $$
  select auth.uid() is not null and exists(
    select 1 from creator_security.creator_introductions i where i.id=target and i.status='open_test'
      and (i.creator_user_id=auth.uid() or creator_security.manages_campaign_workspace(i.workspace_id)))
$$;

create function public.read_creator_introduction_messages(target uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if not creator_security.open_introduction(target) then raise exception 'Conversation access required' using errcode='42501'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at,q.id),'[]'::jsonb)
    from (
      select m.id,m.created_at,m.body,m.sender_id=auth.uid() as mine,
        case when m.sender_id=i.creator_user_id then 'Creator' else 'Workspace' end as sender
      from creator_security.creator_introduction_messages m join creator_security.creator_introductions i on i.id=m.introduction_id
      where m.introduction_id=target order by m.created_at desc,m.id desc limit 50
    ) q
  );
end
$$;

create function public.send_creator_introduction_message(target uuid,message text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not creator_security.open_introduction(target) then raise exception 'Conversation access required' using errcode='42501'; end if;
  insert into creator_security.creator_introduction_messages(introduction_id,sender_id,body)
  values(target,auth.uid(),btrim(message));
end
$$;

revoke all on function public.creator_introduction_fee(),public.request_creator_introduction(uuid,uuid,text),
  public.read_creator_introductions(uuid),public.respond_creator_introduction(uuid,boolean),
  public.reserve_introduction_test_checkout(uuid,boolean),public.reconcile_introduction_test_checkout(uuid,uuid,bigint,text,text),
  creator_security.open_introduction(uuid),public.read_creator_introduction_messages(uuid),public.send_creator_introduction_message(uuid,text)
  from public,anon,authenticated;
grant execute on function public.creator_introduction_fee(),public.request_creator_introduction(uuid,uuid,text),
  public.read_creator_introductions(uuid),public.respond_creator_introduction(uuid,boolean),
  public.reserve_introduction_test_checkout(uuid,boolean),public.read_creator_introduction_messages(uuid),
  public.send_creator_introduction_message(uuid,text) to authenticated;
grant execute on function public.reconcile_introduction_test_checkout(uuid,uuid,bigint,text,text) to service_role;
