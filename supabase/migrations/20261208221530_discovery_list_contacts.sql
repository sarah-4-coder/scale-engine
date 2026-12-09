create function public.read_discovery_list_contacts(workspace uuid, creators uuid[])
returns table(creator_id uuid,email text,phone text)
language plpgsql stable security definer set search_path=''
as $$
begin
  if not creator_security.manages_campaign_workspace(workspace) then
    raise exception 'Workspace access required' using errcode='42501';
  end if;
  if coalesce(cardinality(creators),0)>100 then raise exception 'Select up to 100 creators'; end if;
  if creator_security.discovery_subscription_until(workspace) is null
      or creator_security.discovery_subscription_until(workspace)<=now() then
    return;
  end if;
  return query
    select requested.id, details.email, details.phone
    from (select distinct unnest(creators) as id) requested
    cross join lateral creator_security.available_discovery_contact(requested.id) details
    where details.email is not null or details.phone is not null;
end
$$;
revoke all on function public.read_discovery_list_contacts(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.read_discovery_list_contacts(uuid,uuid[]) to authenticated;
