-- Keep existing owners and admin policies. Add the explicit linked-agency path.
CREATE OR REPLACE FUNCTION creator_security.manages_campaign_workspace(workspace_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.brand_profiles brand
        LEFT JOIN public.agency_profiles agency ON agency.id = brand.agency_id
        WHERE brand.id = workspace_id AND (
            (brand.user_id = auth.uid() AND (
                public.has_role(auth.uid(), 'brand'::public.app_role)
                OR public.has_role(auth.uid(), 'agency'::public.app_role)))
            OR (agency.user_id = auth.uid() AND public.has_role(auth.uid(), 'agency'::public.app_role))
        )
    );
$$;
REVOKE ALL ON FUNCTION creator_security.manages_campaign_workspace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION creator_security.manages_campaign_workspace(uuid) TO authenticated;

CREATE POLICY "Workspace operators manage campaigns"
ON public.campaigns FOR ALL TO authenticated
USING (creator_security.manages_campaign_workspace(brand_id))
WITH CHECK (creator_security.manages_campaign_workspace(brand_id));

CREATE OR REPLACE FUNCTION creator_security.manages_campaign(target_campaign uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.campaigns campaign WHERE campaign.id = target_campaign
        AND creator_security.manages_campaign_workspace(campaign.brand_id)
    );
$$;
REVOKE ALL ON FUNCTION creator_security.manages_campaign(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION creator_security.manages_campaign(uuid) TO authenticated;

CREATE POLICY "Workspace operators manage applications"
ON public.campaign_influencers FOR ALL TO authenticated
USING (creator_security.manages_campaign(campaign_id))
WITH CHECK (creator_security.manages_campaign(campaign_id));

CREATE POLICY "Workspace operators can read campaign agreements"
ON public.contracts FOR SELECT TO authenticated
USING (creator_security.manages_campaign(campaign_id));

CREATE OR REPLACE FUNCTION creator_security.can_view_workspace_applicant(creator_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.campaign_influencers app
        JOIN public.campaigns campaign ON campaign.id = app.campaign_id
        WHERE app.influencer_id = creator_id
          AND creator_security.manages_campaign_workspace(campaign.brand_id)
    );
$$;
REVOKE ALL ON FUNCTION creator_security.can_view_workspace_applicant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION creator_security.can_view_workspace_applicant(uuid) TO authenticated;
CREATE POLICY "Workspace operators can view their applicants"
ON public.influencer_profiles FOR SELECT TO authenticated
USING (creator_security.can_view_workspace_applicant(id));

-- The lock applies to workspace operators even when an older ownership policy grants writes.
CREATE OR REPLACE FUNCTION creator_security.enforce_campaign_handover()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
    IF auth.uid() IS NOT NULL
       AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)
       AND (public.has_role(auth.uid(), 'brand'::public.app_role) OR public.has_role(auth.uid(), 'agency'::public.app_role)) THEN
        IF TG_OP = 'UPDATE' THEN
            IF OLD.campaign_id IS DISTINCT FROM NEW.campaign_id OR OLD.influencer_id IS DISTINCT FROM NEW.influencer_id THEN
                RAISE EXCEPTION 'An application cannot be reassigned' USING ERRCODE = '42501';
            END IF;
        END IF;
        IF EXISTS (
            SELECT 1 FROM public.campaigns c
            WHERE c.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.campaign_id ELSE NEW.campaign_id END
              AND (c.managed_by_dotfluence IS TRUE OR c.transfer_request_status = 'pending')
        ) THEN
            RAISE EXCEPTION 'Dotfluence is managing this campaign' USING ERRCODE = '42501';
        END IF;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION creator_security.enforce_campaign_handover() FROM PUBLIC, authenticated;
CREATE TRIGGER enforce_campaign_handover
BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_influencers
FOR EACH ROW EXECUTE FUNCTION creator_security.enforce_campaign_handover();

CREATE OR REPLACE FUNCTION public.add_workspace_campaign_creators(
    target_campaign uuid, creator_ids uuid[] DEFAULT ARRAY[]::uuid[], roster_phones text[] DEFAULT ARRAY[]::text[], roster_handles text[] DEFAULT ARRAY[]::text[]
) RETURNS TABLE (added integer, already_added integer, unmatched integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    target public.campaigns%ROWTYPE;
    eligible uuid[];
    matched_phones integer;
    requested_ids integer;
    eligible_from_ids integer;
    added_count integer;
BEGIN
    IF auth.uid() IS NULL OR cardinality(creator_ids) + cardinality(roster_phones) > 500
       OR (cardinality(creator_ids) > 0 AND cardinality(roster_phones) > 0) THEN
        RAISE EXCEPTION 'Select up to 500 creators from one list' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO target FROM public.campaigns WHERE id = target_campaign FOR UPDATE;
    IF NOT FOUND OR NOT creator_security.manages_campaign_workspace(target.brand_id) THEN
        RAISE EXCEPTION 'Campaign access required' USING ERRCODE = '42501';
    END IF;
    IF target.status IS DISTINCT FROM 'active' OR target.managed_by_dotfluence IS TRUE OR target.transfer_request_status = 'pending' THEN
        RAISE EXCEPTION 'This campaign is unavailable for assignment' USING ERRCODE = '42501';
    END IF;

    WITH normalized AS (
        SELECT DISTINCT regexp_replace(phone, '[^0-9]', '', 'g') AS phone,
               nullif(lower(regexp_replace(btrim(handle), '^@', '')), '') AS handle
        FROM unnest(roster_phones, roster_handles) AS input(phone, handle)
    ),
    matched AS (
        SELECT DISTINCT creator.id, normalized.phone
        FROM normalized
        JOIN public.influencer_profiles creator
          ON regexp_replace(creator.phone_number, '[^0-9]', '', 'g') =
             CASE WHEN length(normalized.phone) = 10 THEN '91' || normalized.phone ELSE normalized.phone END
          OR regexp_replace(creator.phone_number, '[^0-9]', '', 'g') = normalized.phone
        WHERE length(normalized.phone) BETWEEN 10 AND 15
          AND creator.user_id IS NOT NULL AND creator.is_blocked IS NOT TRUE
          AND (
            EXISTS (SELECT 1 FROM public.agency_profiles agency
                    WHERE agency.id = creator.owned_by_agency_id AND agency.user_id = auth.uid())
            OR (creator.is_private IS FALSE AND normalized.handle IS NOT NULL
                AND lower(regexp_replace(btrim(creator.instagram_handle), '^@', '')) = normalized.handle)
            OR EXISTS (SELECT 1 FROM public.campaign_influencers app
                       JOIN public.campaigns existing ON existing.id = app.campaign_id
                       WHERE app.influencer_id = creator.id AND existing.brand_id = target.brand_id)
          )
    ),
    directory AS (
        SELECT creator.id FROM public.influencer_profiles creator
        WHERE creator.id = ANY(creator_ids) AND creator.user_id IS NOT NULL
          AND creator.is_blocked IS NOT TRUE AND creator.is_private IS FALSE
    )
    SELECT ARRAY(SELECT id FROM matched UNION SELECT id FROM directory),
           (SELECT count(DISTINCT phone)::int FROM matched),
           (SELECT count(DISTINCT id)::int FROM unnest(creator_ids) AS requested(id)),
           (SELECT count(*)::int FROM directory)
    INTO eligible, matched_phones, requested_ids, eligible_from_ids;

    INSERT INTO public.campaign_influencers(campaign_id, influencer_id, status, source)
    SELECT target.id, creator.id, 'applied', 'manual_add' FROM unnest(eligible) AS creator(id)
    ON CONFLICT (campaign_id, influencer_id) DO NOTHING;
    GET DIAGNOSTICS added_count = ROW_COUNT;
    RETURN QUERY SELECT added_count, cardinality(eligible) - added_count,
        requested_ids - eligible_from_ids + (
           SELECT count(DISTINCT regexp_replace(phone, '[^0-9]', '', 'g'))::int
           FROM unnest(roster_phones) AS input(phone)
        ) - matched_phones;
END;
$$;
REVOKE ALL ON FUNCTION public.add_workspace_campaign_creators(uuid,uuid[],text[],text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_workspace_campaign_creators(uuid,uuid[],text[],text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.read_workspace_campaign_counts(workspace_id uuid)
RETURNS TABLE (campaign_id uuid, applicants integer, accepted integer, completed integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
    SELECT campaign.id, count(app.id)::int,
           count(app.id) FILTER (WHERE app.status = 'accepted')::int,
           count(app.id) FILTER (WHERE app.status IN ('completed','paid'))::int
    FROM public.campaigns campaign
    LEFT JOIN public.campaign_influencers app ON app.campaign_id = campaign.id
    WHERE campaign.brand_id = workspace_id
      AND (creator_security.manages_campaign_workspace(workspace_id)
           OR public.has_role(auth.uid(), 'admin'::public.app_role))
    GROUP BY campaign.id;
$$;
REVOKE ALL ON FUNCTION public.read_workspace_campaign_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_workspace_campaign_counts(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.read_agency_campaign_summary(workspace_ids uuid[])
RETURNS TABLE (campaigns integer, creators integer, active integer, pending integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
    SELECT count(DISTINCT campaign.id)::int, count(DISTINCT app.influencer_id)::int,
        count(DISTINCT campaign.id) FILTER (WHERE campaign.status = 'active')::int,
        count(app.id) FILTER (WHERE app.status IN ('applied','pending','influencer_negotiated','content_posted'))::int
    FROM public.campaigns campaign
    LEFT JOIN public.campaign_influencers app ON app.campaign_id = campaign.id
    WHERE campaign.brand_id = ANY(workspace_ids)
      AND creator_security.manages_campaign_workspace(campaign.brand_id);
$$;
REVOKE ALL ON FUNCTION public.read_agency_campaign_summary(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_agency_campaign_summary(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION creator_security.enforce_handover_campaign_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
    IF auth.uid() IS NOT NULL
       AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)
       AND (public.has_role(auth.uid(), 'brand'::public.app_role) OR public.has_role(auth.uid(), 'agency'::public.app_role))
       AND (OLD.managed_by_dotfluence IS TRUE OR OLD.transfer_request_status = 'pending') THEN
        RAISE EXCEPTION 'Dotfluence is managing this campaign' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION creator_security.enforce_handover_campaign_lock() FROM PUBLIC, authenticated;
CREATE TRIGGER enforce_handover_campaign_lock
BEFORE UPDATE OR DELETE ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION creator_security.enforce_handover_campaign_lock();

-- Keep creator eligibility aligned with workspace targeting and legacy city keys.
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
                WHEN jsonb_typeof(coalesce(campaign.eligibility->'allowed_cities', campaign.eligibility->'cities')) = 'array'
                    THEN ARRAY(SELECT jsonb_array_elements_text(coalesce(campaign.eligibility->'allowed_cities', campaign.eligibility->'cities')))
                ELSE ARRAY[]::text[]
            END AS cities,
            CASE
                WHEN (campaign.eligibility->>'min_followers') ~ '^[0-9]{1,10}$'
                    THEN (campaign.eligibility->>'min_followers')::bigint
                ELSE 0
            END AS min_followers,
            CASE
                WHEN (campaign.eligibility->>'max_followers') ~ '^[0-9]{1,12}$'
                    THEN (campaign.eligibility->>'max_followers')::bigint
                ELSE NULL
            END AS max_followers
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
              AND (eligibility.max_followers IS NULL OR coalesce(creator.followers_count, 0) <= eligibility.max_followers)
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
