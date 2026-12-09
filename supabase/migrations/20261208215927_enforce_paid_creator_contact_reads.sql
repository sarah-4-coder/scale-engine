create or replace function public.read_creator_contacts(creator_ids uuid[] default null,target_campaign uuid default null)
returns table(id uuid,email text,phone_number text)
language sql stable security definer set search_path=''
as $$
  select p.id,
    case when p.user_id=auth.uid() or scope.is_admin then p.email else business.email end,
    case when p.user_id=auth.uid() or scope.is_admin then p.phone_number else business.phone end
  from public.influencer_profiles p
  cross join lateral (select public.has_role(auth.uid(),'admin'::public.app_role) as is_admin) scope
  left join public.campaigns c on c.id=target_campaign
  left join creator_security.discovery_contact_purchases purchase
    on purchase.workspace_id=c.brand_id and purchase.creator_id=p.id
    and purchase.creator_user_id=p.user_id and purchase.verified_at is not null
  left join lateral creator_security.available_discovery_contact(p.id) business
    on purchase.id is not null
  where auth.uid() is not null and (
    creator_ids is null and p.user_id=auth.uid()
    or creator_ids is not null and p.id=any(creator_ids) and (
      p.user_id=auth.uid() or scope.is_admin
      or (purchase.id is not null and creator_security.manages_campaign_workspace(c.brand_id)
        and exists(select 1 from public.campaign_influencers i where i.campaign_id=c.id and i.influencer_id=p.id))
    )
  )
$$;
revoke all on function public.read_creator_contacts(uuid[],uuid) from public,anon;
grant execute on function public.read_creator_contacts(uuid[],uuid) to authenticated;
