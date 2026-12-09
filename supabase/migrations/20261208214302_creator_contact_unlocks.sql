-- Retire the introduction workflow while retaining any historical records.
revoke execute on function public.creator_introduction_fee(),public.request_creator_introduction(uuid,uuid,text),
  public.read_creator_introductions(uuid),public.respond_creator_introduction(uuid,boolean),
  public.reserve_introduction_test_checkout(uuid,boolean),public.read_creator_introduction_messages(uuid),
  public.send_creator_introduction_message(uuid,text) from authenticated;
revoke execute on function public.reconcile_introduction_test_checkout(uuid,uuid,bigint,text,text) from service_role;

create table creator_security.discovery_contacts (
  creator_user_id uuid primary key references auth.users(id) on delete cascade,
  business_email text,
  business_phone text,
  share_in_test boolean not null default false,
  updated_at timestamptz not null default now(),
  check (business_email is null or (char_length(business_email)<=254 and business_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  check (business_phone is null or business_phone ~ '^\+[1-9][0-9]{7,14}$'),
  check (not share_in_test or business_email is not null or business_phone is not null)
);
create table creator_security.discovery_contact_purchases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.brand_profiles(id) on delete cascade,
  creator_id uuid not null references public.influencer_profiles(id) on delete cascade,
  creator_user_id uuid not null references auth.users(id) on delete cascade,
  fee_rupees integer not null check(fee_rupees>0),
  checkout_ref uuid unique,
  test_payment_id text unique,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  unique(workspace_id,creator_id)
);
alter table creator_security.discovery_contacts enable row level security;
alter table creator_security.discovery_contact_purchases enable row level security;
revoke all on creator_security.discovery_contacts,creator_security.discovery_contact_purchases from public,anon,authenticated;

create function creator_security.discovery_fee(followers bigint) returns integer
language sql immutable set search_path='' as $$
  select case when coalesce(followers,0)<10000 then 99 when followers<50000 then 199
    when followers<100000 then 299 when followers<500000 then 499 else 799 end
$$;

create function public.read_discovery_contact_settings()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_build_object('email',business_email,'phone',business_phone,'share',share_in_test)
    from creator_security.discovery_contacts where creator_user_id=auth.uid()),'{}'::jsonb)
$$;

create function public.save_discovery_contact_settings(email text,phone text,share boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'influencer'::public.app_role) then
    raise exception 'Creator access required' using errcode='42501';
  end if;
  insert into creator_security.discovery_contacts(creator_user_id,business_email,business_phone,share_in_test)
  values(auth.uid(),nullif(btrim(email),''),nullif(regexp_replace(btrim(phone),'[[:space:]-]','','g'),''),share)
  on conflict(creator_user_id) do update set business_email=excluded.business_email,
    business_phone=excluded.business_phone,share_in_test=excluded.share_in_test,updated_at=now();
end
$$;

create function creator_security.available_discovery_contact(target uuid)
returns table(creator_user_id uuid,followers bigint,email text,phone text)
language sql stable set search_path='' as $$
  select p.user_id,p.followers_count::bigint,c.business_email,c.business_phone
  from public.influencer_profiles p left join creator_security.discovery_contacts c
    on c.creator_user_id=p.user_id and c.share_in_test
  where p.id=target and p.user_id is not null and p.is_private is false and p.is_blocked is not true
$$;

create function public.read_discovery_contact_quote(workspace uuid,creator uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare profile record; purchase creator_security.discovery_contact_purchases%rowtype;
begin
  if not creator_security.manages_campaign_workspace(workspace) then raise exception 'Workspace access required' using errcode='42501'; end if;
  select * into profile from creator_security.available_discovery_contact(creator);
  if not found then return jsonb_build_object('available',false); end if;
  select * into purchase from creator_security.discovery_contact_purchases p where p.workspace_id=workspace and p.creator_id=creator;
  return jsonb_build_object('available',profile.email is not null or profile.phone is not null,
    'fee',coalesce(purchase.fee_rupees,creator_security.discovery_fee(profile.followers)),
    'unlocked',purchase.verified_at is not null and purchase.creator_user_id=profile.creator_user_id,
    'purchase_id',purchase.id,
    'email',case when purchase.verified_at is not null and purchase.creator_user_id=profile.creator_user_id then profile.email end,
    'phone',case when purchase.verified_at is not null and purchase.creator_user_id=profile.creator_user_id then profile.phone end);
end
$$;

create function public.reserve_discovery_contact(workspace uuid,creator uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare profile record; purchase_id uuid;
begin
  if not creator_security.manages_campaign_workspace(workspace) then raise exception 'Workspace access required' using errcode='42501'; end if;
  select * into profile from creator_security.available_discovery_contact(creator);
  if not found or (profile.email is null and profile.phone is null) then
    raise exception 'This creator has no contact details available for Test Mode';
  end if;
  insert into creator_security.discovery_contact_purchases(workspace_id,creator_id,creator_user_id,fee_rupees)
  values(workspace,creator,profile.creator_user_id,creator_security.discovery_fee(profile.followers))
  on conflict(workspace_id,creator_id) do nothing returning id into purchase_id;
  if purchase_id is null then
    select id into purchase_id from creator_security.discovery_contact_purchases p
      where p.workspace_id=workspace and p.creator_id=creator and p.creator_user_id=profile.creator_user_id;
  end if;
  if purchase_id is null then raise exception 'Creator profile ownership changed'; end if;
  return purchase_id;
end
$$;

create function public.reserve_contact_test_checkout(target uuid,start_checkout boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item creator_security.discovery_contact_purchases%rowtype; profile record;
begin
  select * into strict item from creator_security.discovery_contact_purchases where id=target for update;
  if not creator_security.manages_campaign_workspace(item.workspace_id) then raise exception 'Workspace access required' using errcode='42501'; end if;
  if item.verified_at is not null then return jsonb_build_object('status','paid_test'); end if;
  if start_checkout then
    select * into profile from creator_security.available_discovery_contact(item.creator_id);
    if not found or profile.creator_user_id<>item.creator_user_id or (profile.email is null and profile.phone is null) then
      raise exception 'This creator is no longer sharing contact details';
    end if;
    if item.checkout_ref is null then
      update creator_security.discovery_contact_purchases set checkout_ref=gen_random_uuid() where id=target returning * into item;
    end if;
  end if;
  return jsonb_build_object('status','quoted','reference',item.checkout_ref,'amount',item.fee_rupees*100);
end
$$;

create function public.reconcile_contact_test_checkout(target uuid,reference uuid,amount bigint,provider_status text,payment text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare item creator_security.discovery_contact_purchases%rowtype;
begin
  select * into strict item from creator_security.discovery_contact_purchases where id=target for update;
  if reference is null or reference is distinct from item.checkout_ref or amount is distinct from item.fee_rupees::bigint*100 then return false; end if;
  if item.verified_at is not null then return item.test_payment_id=payment; end if;
  if provider_status in ('expired','cancelled') then
    update creator_security.discovery_contact_purchases set checkout_ref=null where id=target; return false;
  end if;
  if provider_status is distinct from 'paid' or payment is null or payment !~ '^pay_[A-Za-z0-9]+$' then return false; end if;
  update creator_security.discovery_contact_purchases set verified_at=now(),test_payment_id=payment where id=target;
  return true;
end
$$;

revoke all on function creator_security.discovery_fee(bigint),creator_security.available_discovery_contact(uuid),
  public.read_discovery_contact_settings(),public.save_discovery_contact_settings(text,text,boolean),
  public.read_discovery_contact_quote(uuid,uuid),public.reserve_discovery_contact(uuid,uuid),
  public.reserve_contact_test_checkout(uuid,boolean),public.reconcile_contact_test_checkout(uuid,uuid,bigint,text,text)
  from public,anon,authenticated;
grant execute on function public.read_discovery_contact_settings(),public.save_discovery_contact_settings(text,text,boolean),
  public.read_discovery_contact_quote(uuid,uuid),public.reserve_discovery_contact(uuid,uuid),
  public.reserve_contact_test_checkout(uuid,boolean) to authenticated;
grant execute on function public.reconcile_contact_test_checkout(uuid,uuid,bigint,text,text) to service_role;
