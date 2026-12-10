-- The pilot starts empty. Only an operator may add a verified test destination.
create table public.creator_notification_testers (
  user_id uuid primary key references auth.users on delete cascade,
  email text,
  sms text check (sms ~ '^\+[1-9][0-9]{7,14}$')
);
create table public.creator_push_keys (
  id boolean primary key default true check (id),
  public_key text not null, private_key text not null
);
create table public.creator_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.creator_notification_testers on delete cascade,
  endpoint text unique not null,
  subscription jsonb not null
);
create table public.creator_notice_delivery (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.creator_notification_testers on delete cascade,
  notification_id uuid not null references public.notifications on delete cascade,
  channel text not null check (channel in ('email','sms','push')),
  device_id uuid references public.creator_push_devices on delete cascade,
  attempts integer not null default 0, due_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  unique nulls not distinct(notification_id,channel,device_id)
);
create index creator_notice_due on public.creator_notice_delivery(due_at) where status='pending';
alter table public.creator_notification_testers enable row level security;
alter table public.creator_push_keys enable row level security;
alter table public.creator_push_devices enable row level security;
alter table public.creator_notice_delivery enable row level security;
revoke all on public.creator_notification_testers,public.creator_push_keys,public.creator_push_devices,public.creator_notice_delivery from public,anon,authenticated;
grant select,insert,update,delete on public.creator_notification_testers,public.creator_push_keys,public.creator_push_devices,public.creator_notice_delivery to service_role;

create function public.queue_creator_pilot_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.role='influencer' then
    insert into public.creator_notice_delivery(user_id,notification_id,channel,device_id)
    select t.user_id,new.id,c.channel,c.device_id
    from public.creator_notification_testers t cross join lateral (
      select 'email' as channel,null::uuid as device_id where t.email is not null
      union all select 'sms',null::uuid where t.sms is not null
      union all select 'push',d.id from public.creator_push_devices d where d.user_id=t.user_id
    ) c where t.user_id=new.user_id;
  end if;
  return new;
end $$;
revoke all on function public.queue_creator_pilot_notice() from public,anon,authenticated;
create trigger creator_pilot_delivery after insert on public.notifications for each row execute function public.queue_creator_pilot_notice();

create function public.claim_creator_pilot_delivery() returns table (
  job_id bigint, attempt integer, channel text, email text, sms text, title text, message text, device_id uuid, subscription jsonb
) language sql set search_path='' as $$
  with batch as (
    select j.id from public.creator_notice_delivery j where j.status='pending' and j.due_at<=now()
    order by j.due_at,j.id limit 5 for update skip locked
  ), claimed as (
    update public.creator_notice_delivery j set attempts=j.attempts+1,due_at=now()+interval '10 minutes'
    from batch where j.id=batch.id returning j.*
  )
  select j.id,j.attempts,j.channel,t.email,t.sms,n.title,n.message,d.id,d.subscription
  from claimed j join public.creator_notification_testers t on t.user_id=j.user_id
  join public.notifications n on n.id=j.notification_id and n.user_id=t.user_id
  left join public.creator_push_devices d on d.id=j.device_id and d.user_id=t.user_id
$$;
revoke all on function public.claim_creator_pilot_delivery() from public,anon,authenticated;
grant execute on function public.claim_creator_pilot_delivery() to service_role;
