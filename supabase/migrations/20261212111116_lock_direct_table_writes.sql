-- Week 1 hardening: close direct REST writes that bypass the app.
-- Every caller of the public API holds the project URL and publishable key, so the
-- table rules below are the only thing that stops a signed-in user from editing rows.

-- 1. Roles are assigned only by handle_new_user (signup) or by an admin in SQL.
drop policy if exists "Users can insert own role" on public.user_roles;
drop policy if exists "Users can update own role" on public.user_roles;
revoke insert, update, delete, truncate on public.user_roles from anon, authenticated;

-- 2. verify_profile is an admin action.
create or replace function public.verify_profile(profile_id uuid, profile_type text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Only administrators can verify profiles' using errcode = '42501';
  end if;
  if profile_type = 'brand' then
    update public.brand_profiles set is_verified = true where id = profile_id;
  elsif profile_type = 'agency' then
    update public.agency_profiles set is_verified = true where id = profile_id;
  end if;
end
$$;
revoke all on function public.verify_profile(uuid, text) from public, anon;
grant execute on function public.verify_profile(uuid, text) to authenticated;

-- 3. Ledger rows come from admins or from SECURITY DEFINER payment functions only.
drop policy if exists "Authorized users can log transactions" on public.transactions;
revoke insert, update, delete, truncate on public.transactions from anon;

-- 4. Creators may only move their own application through creator steps.
--    Runs as the caller (no SECURITY DEFINER) so current_user is 'authenticated' for
--    direct API writes and the function owner inside trusted RPCs, which are skipped.
create or replace function creator_security.guard_creator_application_update()
returns trigger language plpgsql set search_path = ''
as $$
declare
  base numeric;
begin
  if current_user not in ('anon', 'authenticated') or auth.uid() is null
     or public.has_role(auth.uid(), 'admin'::public.app_role)
     or creator_security.manages_campaign(old.campaign_id)
     or not exists (select 1 from public.influencer_profiles p
                    where p.id = old.influencer_id and p.user_id = auth.uid()) then
    return new;
  end if;

  if (new.id, new.campaign_id, new.influencer_id, new.funding_status, new.net_payout,
      new.platform_fee_amount, new.agency_fee_amount, new.tds_amount, new.approved_at,
      new.completed_at, new.source, new.contract_signed, new.barter_contract_signed,
      new.barter_delivery_status, new.created_at)
     is distinct from
     (old.id, old.campaign_id, old.influencer_id, old.funding_status, old.net_payout,
      old.platform_fee_amount, old.agency_fee_amount, old.tds_amount, old.approved_at,
      old.completed_at, old.source, old.contract_signed, old.barter_contract_signed,
      old.barter_delivery_status, old.created_at) then
    raise exception 'Creators cannot change this application field' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'influencer_negotiated' and old.status in ('shortlisted', 'admin_negotiated', 'influencer_negotiated') then
      null;
    elsif new.status = 'accepted' and old.status in ('shortlisted', 'admin_negotiated') then
      null;
    elsif new.status = 'content_posted' and old.status in ('accepted', 'product_sent', 'content_rejected') then
      null;
    else
      raise exception 'This campaign step is not available' using errcode = '42501';
    end if;
  end if;

  if new.final_payout is distinct from old.final_payout then
    select c.base_payout into base from public.campaigns c where c.id = old.campaign_id;
    if not (new.status = 'accepted' and old.status is distinct from 'accepted' and (
         new.final_payout = base
         or (old.status = 'admin_negotiated' and new.final_payout = old.requested_payout))) then
      raise exception 'The payout must match the offer' using errcode = '42501';
    end if;
  end if;

  if new.requested_payout is distinct from old.requested_payout
     and new.status is distinct from 'influencer_negotiated' then
    raise exception 'Payout requests need a negotiation' using errcode = '42501';
  end if;

  return new;
end
$$;
revoke all on function creator_security.guard_creator_application_update() from public, anon, authenticated;
drop trigger if exists guard_creator_application_update on public.campaign_influencers;
create trigger guard_creator_application_update
before update on public.campaign_influencers
for each row execute function creator_security.guard_creator_application_update();

-- 5. Creators cannot unblock themselves or change ownership and payout-account links.
create or replace function creator_security.guard_creator_profile_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') or auth.uid() is null
     or public.has_role(auth.uid(), 'admin'::public.app_role) then
    return new;
  end if;
  if (new.id, new.user_id, new.is_blocked, new.blocked_at, new.blocked_reason,
      new.blocked_by_user_id, new.owned_by_agency_id, new.razorpay_account_id)
     is distinct from
     (old.id, old.user_id, old.is_blocked, old.blocked_at, old.blocked_reason,
      old.blocked_by_user_id, old.owned_by_agency_id, old.razorpay_account_id) then
    raise exception 'This profile field is managed by Dotfluence' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function creator_security.guard_creator_profile_update() from public, anon, authenticated;
drop trigger if exists guard_creator_profile_update on public.influencer_profiles;
create trigger guard_creator_profile_update
before update on public.influencer_profiles
for each row execute function creator_security.guard_creator_profile_update();
