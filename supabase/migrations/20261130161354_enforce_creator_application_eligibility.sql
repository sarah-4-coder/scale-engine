-- Creator self-service applications use this policy. Back-office policies are unchanged.
CREATE SCHEMA IF NOT EXISTS creator_security;
REVOKE ALL ON SCHEMA creator_security FROM PUBLIC;
GRANT USAGE ON SCHEMA creator_security TO authenticated;

CREATE OR REPLACE FUNCTION creator_security.can_self_apply(
    target_campaign uuid, target_creator uuid, application_source text
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.influencer_profiles AS creator
        JOIN public.campaigns AS campaign ON campaign.id = target_campaign
        JOIN auth.users AS account ON account.id = creator.user_id
        CROSS JOIN LATERAL (
            SELECT CASE
                WHEN jsonb_typeof(campaign.eligibility->'allowed_niches') = 'array'
                    THEN ARRAY(SELECT jsonb_array_elements_text(campaign.eligibility->'allowed_niches'))
                ELSE ARRAY[]::text[]
            END AS niches,
            CASE
                WHEN jsonb_typeof(campaign.eligibility->'allowed_cities') = 'array'
                    THEN ARRAY(SELECT jsonb_array_elements_text(campaign.eligibility->'allowed_cities'))
                ELSE ARRAY[]::text[]
            END AS cities,
            CASE
                WHEN (campaign.eligibility->>'min_followers') ~ '^[0-9]{1,10}$'
                    THEN (campaign.eligibility->>'min_followers')::bigint
                ELSE 0
            END AS min_followers
        ) AS eligibility
        WHERE creator.id = target_creator
          AND creator.user_id = auth.uid()
          AND public.has_role(auth.uid(), 'influencer'::public.app_role)
          AND creator.is_blocked IS NOT TRUE
          AND campaign.status = 'active'
          AND (campaign.application_deadline IS NULL OR campaign.application_deadline >= now())
          AND (
            (
              creator.profile_completed IS TRUE
              AND EXISTS (SELECT 1 FROM unnest(creator.niches) AS niche(value) WHERE trim(value) <> '')
              AND coalesce(creator.followers_count, 0) >= eligibility.min_followers
              AND (cardinality(eligibility.cities) = 0 OR EXISTS (
                  SELECT 1 FROM unnest(eligibility.cities) AS city(value)
                  WHERE lower(trim(value)) = lower(trim(creator.city))
              ))
              AND EXISTS (
                  SELECT 1
                  FROM unnest(creator.niches) AS actual(value)
                  WHERE trim(actual.value) <> ''
                  AND (
                      (cardinality(eligibility.niches) = 0 AND coalesce(cardinality(campaign.niches), 0) = 0)
                      OR EXISTS (
                          SELECT 1 FROM unnest(CASE WHEN cardinality(eligibility.niches) > 0
                              THEN eligibility.niches ELSE campaign.niches END) AS required(value)
                          WHERE lower(trim(required.value)) = lower(trim(actual.value))
                      )
                  )
              )
            )
            OR (
              application_source = 'magic_link'
              AND account.phone_confirmed_at IS NOT NULL
              AND EXISTS (
                  SELECT 1 FROM public.invitation_stubs AS invite
                  WHERE invite.campaign_id = campaign.id
                    AND invite.status IN ('pending', 'claimed')
                    AND nullif(regexp_replace(account.phone, '[^0-9]', '', 'g'), '') IS NOT NULL
                    AND regexp_replace(invite.phone_number, '[^0-9]', '', 'g') IN (
                        regexp_replace(account.phone, '[^0-9]', '', 'g'),
                        CASE WHEN regexp_replace(account.phone, '[^0-9]', '', 'g') ~ '^91[0-9]{10}$'
                          THEN substr(regexp_replace(account.phone, '[^0-9]', '', 'g'), 3) END
                    )
              )
            )
          )
    );
$$;
REVOKE ALL ON FUNCTION creator_security.can_self_apply(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION creator_security.can_self_apply(uuid, uuid, text) TO authenticated;

DROP POLICY IF EXISTS "Influencer apply campaign" ON public.campaign_influencers;
CREATE POLICY "Influencer apply campaign"
ON public.campaign_influencers FOR INSERT TO authenticated
WITH CHECK (
    status = 'applied'
    AND final_payout IS NULL
    AND coalesce(net_payout, 0) = 0
    AND coalesce(funding_status, 'unfunded') = 'unfunded'
    AND contract_signed IS NOT TRUE
    AND creator_security.can_self_apply(campaign_id, influencer_id, source)
);

-- Invite links expose the linked campaign without exposing invite recipients.
CREATE OR REPLACE FUNCTION public.resolve_creator_campaign_invite(invite_hash text)
RETURNS TABLE (campaign_id uuid, campaign_name text, campaign_slug text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT campaign.id, campaign.name, campaign.slug, invite.status
    FROM public.invitation_stubs AS invite
    JOIN public.campaigns AS campaign ON campaign.id = invite.campaign_id
    WHERE invite.unique_hash = invite_hash
    LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.resolve_creator_campaign_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_creator_campaign_invite(text) TO anon, authenticated;
DROP POLICY IF EXISTS "Public can view stubs by hash" ON public.invitation_stubs;
