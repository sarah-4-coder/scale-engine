create table public.managed_campaign_requests (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns on delete cascade,
  workspace_id uuid not null references public.brand_profiles on delete cascade,
  requested_by uuid references auth.users on delete set null,
  kind text not null check(kind in ('edit','remove')),
  proposal jsonb not null,
  original jsonb not null,
  reason text not null,
  status text not null default 'pending' check(status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index managed_campaign_pending_request on public.managed_campaign_requests(campaign_id) where status='pending';
create index managed_campaign_requests_recent on public.managed_campaign_requests(status,created_at desc);
alter table public.managed_campaign_requests enable row level security;
revoke all on public.managed_campaign_requests from public,anon,authenticated;
grant select on public.managed_campaign_requests to authenticated;
create policy managed_campaign_request_read on public.managed_campaign_requests for select to authenticated
using (public.has_role((select auth.uid()),'admin') or creator_security.manages_campaign_workspace(workspace_id));

create function creator_security.campaign_brief(c public.campaigns) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('name',c.name,'description',c.description,'deliverables',c.deliverables,'timeline',c.timeline)
$$;

create function public.request_managed_campaign_change(target uuid, change_kind text, proposed jsonb, explanation text) returns uuid
language plpgsql security definer set search_path='' as $$
declare campaign public.campaigns; request_id uuid; brief jsonb;
begin
  select * into campaign from public.campaigns c where c.id=target
    and c.managed_by_dotfluence and c.status is distinct from 'archived'
    and creator_security.manages_campaign_workspace(c.brand_id) for update;
  if not found then raise exception 'Managed campaign not available in your workspace' using errcode='42501'; end if;
  if change_kind is null or change_kind not in ('edit','remove') or coalesce(length(btrim(explanation)),0) not between 1 and 1200 then
    raise exception 'Explain the change in 1 to 1,200 characters';
  end if;
  if change_kind='edit' then
    if jsonb_typeof(proposed) is distinct from 'object' or coalesce(length(btrim(proposed->>'name')),0) not between 1 and 200
      or coalesce(length(btrim(proposed->>'deliverables')),0) not between 1 and 6000
      or coalesce(length(btrim(proposed->>'timeline')),0) not between 1 and 500
      or coalesce(length(proposed->>'description'),0)>6000 then raise exception 'Enter a valid name, deliverables, timeline and description'; end if;
    brief:=jsonb_build_object('name',btrim(proposed->>'name'),'description',nullif(btrim(proposed->>'description'),''),
      'deliverables',btrim(proposed->>'deliverables'),'timeline',btrim(proposed->>'timeline'));
    if brief=creator_security.campaign_brief(campaign) then raise exception 'Change at least one campaign field'; end if;
  else brief:='{}'; end if;
  insert into public.managed_campaign_requests(campaign_id,workspace_id,requested_by,kind,proposal,original,reason)
    values(campaign.id,campaign.brand_id,auth.uid(),change_kind,brief,creator_security.campaign_brief(campaign),btrim(explanation))
    on conflict (campaign_id) where status='pending' do nothing returning id into request_id;
  if request_id is null then raise exception 'A request for this campaign is already awaiting review'; end if;
  perform creator_security.notify_admin_group('managed_campaign_request',
    case when change_kind='edit' then 'Managed campaign edit requested' else 'Managed campaign deletion requested' end,
    campaign.name,jsonb_build_object('request_id',request_id,'workspace_id',campaign.brand_id));
  return request_id;
end $$;

create function public.resolve_managed_campaign_change(target_request uuid, approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare item public.managed_campaign_requests; campaign public.campaigns; subject text;
begin
  if not coalesce(public.has_role(auth.uid(),'admin'),false) or approve is null then raise exception 'Administrator access required' using errcode='42501'; end if;
  select * into item from public.managed_campaign_requests where id=target_request;
  if not found then raise exception 'Request not found'; end if;
  select * into campaign from public.campaigns where id=item.campaign_id for update;
  select * into item from public.managed_campaign_requests where id=target_request and status='pending' for update;
  if not found then raise exception 'This request has already been reviewed'; end if;
  if approve then
    if campaign.status='archived' or campaign.managed_by_dotfluence is not true or campaign.brand_id<>item.workspace_id then
      raise exception 'The campaign is no longer available for this request';
    end if;
    if item.kind='edit' then
      if item.original is distinct from creator_security.campaign_brief(campaign) then raise exception 'The brief changed after submission. Decline this request and ask the workspace to resubmit.'; end if;
      update public.campaigns set name=item.proposal->>'name',description=item.proposal->>'description',
        deliverables=item.proposal->>'deliverables',timeline=item.proposal->>'timeline' where id=campaign.id;
    else
      update public.campaigns set status='archived' where id=campaign.id;
    end if;
  end if;
  update public.managed_campaign_requests set status=case when approve then 'approved' else 'declined' end,resolved_at=now() where id=item.id;
  subject:=(case when item.kind='edit' then 'Campaign edit request ' else 'Campaign deletion request ' end)||(case when approve then 'approved' else 'declined' end);
  perform creator_security.notice_workspace(item.workspace_id,'managed_campaign_decision',subject,campaign.name,
    jsonb_build_object('campaign_id',campaign.id,'request_id',item.id));
end $$;
revoke all on function creator_security.campaign_brief(public.campaigns), public.request_managed_campaign_change(uuid,text,jsonb,text),
  public.resolve_managed_campaign_change(uuid,boolean) from public,anon,authenticated;
grant execute on function public.request_managed_campaign_change(uuid,text,jsonb,text),public.resolve_managed_campaign_change(uuid,boolean) to authenticated;
