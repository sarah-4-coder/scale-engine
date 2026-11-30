CREATE INDEX IF NOT EXISTS campaigns_brand_created_idx
ON public.campaigns (brand_id, created_at DESC);

CREATE INDEX IF NOT EXISTS brand_profiles_agency_created_idx
ON public.brand_profiles (agency_id, created_at);

CREATE FUNCTION public.read_workspace_dashboard(workspace_id uuid)
RETURNS TABLE (campaign_count integer, active_campaigns integer, total_applicants integer,
    accepted_influencers integer, recent_activity jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $$
    WITH scoped_campaigns AS MATERIALIZED (
        SELECT c.id, c.name, c.status, c.created_at FROM public.campaigns c
        WHERE c.brand_id = workspace_id AND creator_security.manages_campaign_workspace(workspace_id)
    ), campaign_totals AS (
        SELECT count(*)::int AS total, count(*) FILTER (WHERE c.status = 'active')::int AS active
        FROM scoped_campaigns c
    ), application_totals AS (
        SELECT count(*)::int AS total, count(*) FILTER (WHERE a.status = 'accepted')::int AS accepted
        FROM public.campaign_influencers a JOIN scoped_campaigns c ON c.id = a.campaign_id
    ), recent AS (
        (SELECT 'Campaign created' AS action, c.name AS details, c.created_at
          FROM scoped_campaigns c ORDER BY c.created_at DESC LIMIT 3)
        UNION ALL
        (SELECT 'New applicant' AS action, c.name AS details, a.created_at
          FROM public.campaign_influencers a JOIN scoped_campaigns c ON c.id = a.campaign_id
          ORDER BY a.created_at DESC LIMIT 3)
    )
    SELECT ct.total, ct.active, at.total, at.accepted,
        coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC NULLS LAST) FROM recent r), '[]'::jsonb)
    FROM campaign_totals ct CROSS JOIN application_totals at;
$$;
REVOKE ALL ON FUNCTION public.read_workspace_dashboard(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_workspace_dashboard(uuid) TO authenticated;
