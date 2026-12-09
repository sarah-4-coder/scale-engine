create function public.admin_read_discovery_purchases()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]'::jsonb)
    from (
      select d.id,d.created_at,d.verified_at,d.fee_rupees,d.test_payment_id,
        b.company_name as workspace_name,a.agency_name,p.full_name as creator_name,p.instagram_handle
      from creator_security.discovery_contact_purchases d
      join public.brand_profiles b on b.id=d.workspace_id
      left join public.agency_profiles a on a.id=b.agency_id
      join public.influencer_profiles p on p.id=d.creator_id
      order by d.created_at desc,d.id limit 200
    ) q
  );
end
$$;

create function public.admin_find_discovery_creators(search_term text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if coalesce(char_length(btrim(search_term)),0)<2 then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(q) order by q.full_name,q.id),'[]'::jsonb)
    from (
      select p.id,p.full_name,p.instagram_handle,
        coalesce(c.share_in_test,false) as listed,
        coalesce(c.share_in_test,false) and c.business_email is not null as has_email,
        coalesce(c.share_in_test,false) and c.business_phone is not null as has_phone
      from public.influencer_profiles p
      left join creator_security.discovery_contacts c on c.creator_user_id=p.user_id
      where p.user_id is not null and p.is_private is false and p.is_blocked is not true
        and (strpos(lower(p.full_name),lower(btrim(search_term)))>0
          or strpos(lower(p.instagram_handle),lower(ltrim(btrim(search_term),'@')))>0)
      order by p.full_name,p.id limit 20
    ) q
  );
end
$$;

create function public.admin_add_discovery_business_contact(creator uuid,email text,phone text)
returns void language plpgsql security definer set search_path=''
as $$
declare
  creator_user uuid;
  new_email text := nullif(btrim(email),'');
  new_phone text := nullif(regexp_replace(btrim(phone),'[[:space:]-]','','g'),'');
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if new_email is null and new_phone is null then raise exception 'Enter a business email or phone'; end if;
  select p.user_id into creator_user from public.influencer_profiles p where p.id=creator
    and p.user_id is not null and p.is_private is false and p.is_blocked is not true;
  if creator_user is null then raise exception 'This creator is unavailable in Discovery'; end if;
  insert into creator_security.discovery_contacts as saved(creator_user_id,business_email,business_phone,share_in_test)
  values(creator_user,new_email,new_phone,true)
  on conflict(creator_user_id) do update set
    business_email=coalesce(excluded.business_email,saved.business_email),
    business_phone=coalesce(excluded.business_phone,saved.business_phone),
    share_in_test=true,updated_at=now()
  where saved.share_in_test;
  if not found then
    raise exception 'This creator removed their Discovery listing. They can restore it in their contact settings.';
  end if;
end
$$;

revoke all on function public.admin_read_discovery_purchases(),public.admin_find_discovery_creators(text),
  public.admin_add_discovery_business_contact(uuid,text,text) from public,anon,authenticated;
grant execute on function public.admin_read_discovery_purchases(),public.admin_find_discovery_creators(text),
  public.admin_add_discovery_business_contact(uuid,text,text) to authenticated;
