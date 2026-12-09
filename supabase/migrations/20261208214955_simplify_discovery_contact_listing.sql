-- Saving a Discovery business contact lists it for verified test checkout.
-- Existing choices and sign-in contact fields are unchanged.
create function public.save_discovery_contact_settings(email text, phone text)
returns void language sql set search_path=''
as $$
  select public.save_discovery_contact_settings(
    email,
    phone,
    nullif(btrim(email),'') is not null or nullif(btrim(phone),'') is not null
  )
$$;

revoke all on function public.save_discovery_contact_settings(text,text) from public,anon,authenticated;
grant execute on function public.save_discovery_contact_settings(text,text) to authenticated;
