CREATE OR REPLACE FUNCTION public.read_creator_contacts(creator_ids uuid[] DEFAULT NULL, target_campaign uuid DEFAULT NULL)
RETURNS TABLE (id uuid, email text, phone_number text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT creator.id, creator.email, creator.phone_number
    FROM public.influencer_profiles creator
    WHERE auth.uid() IS NOT NULL
      AND (
         creator_ids IS NULL AND creator.user_id = auth.uid()
         OR creator_ids IS NOT NULL AND creator.id = ANY(creator_ids) AND (
           creator.user_id = auth.uid()
           OR public.has_role(auth.uid(), 'admin'::public.app_role)
           OR EXISTS (
             SELECT 1
             FROM public.campaign_influencers app
             JOIN public.campaigns campaign ON campaign.id = app.campaign_id
             LEFT JOIN public.brand_profiles brand ON brand.id = campaign.brand_id
             LEFT JOIN public.agency_profiles agency ON agency.id = brand.agency_id
             WHERE app.influencer_id = creator.id AND app.campaign_id = target_campaign
               AND (
                 (public.has_role(auth.uid(), 'brand'::public.app_role)
                   AND coalesce(brand.user_id, campaign.brand_user_id) = auth.uid())
                 OR (public.has_role(auth.uid(), 'agency'::public.app_role)
                   AND (agency.user_id = auth.uid() OR brand.user_id = auth.uid()))
               )
           )
         )
      );
$$;
REVOKE ALL ON FUNCTION public.read_creator_contacts(uuid[],uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_creator_contacts(uuid[],uuid) TO authenticated;

-- Roster matching is limited to creators already managed by the agency.
CREATE OR REPLACE FUNCTION public.match_agency_roster_creators(phones text[])
RETURNS TABLE (id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT creator.id
    FROM public.influencer_profiles creator
    JOIN public.agency_profiles agency ON agency.id = creator.owned_by_agency_id
    WHERE agency.user_id = auth.uid() AND public.has_role(auth.uid(), 'agency'::public.app_role)
      AND creator.phone_number = ANY(phones);
$$;
REVOKE ALL ON FUNCTION public.match_agency_roster_creators(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_agency_roster_creators(text[]) TO authenticated;

REVOKE SELECT (email, phone_number) ON TABLE public.influencer_profiles FROM PUBLIC, anon, authenticated;
