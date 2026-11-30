CREATE TABLE public.creator_whatsapp_consent (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    phone text NOT NULL,
    granted_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.campaign_whatsapp_outreach (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
    recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','accepted','rejected','unknown','skipped')),
    provider_message_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(campaign_id, recipient_id)
);
ALTER TABLE public.creator_whatsapp_consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_whatsapp_outreach ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_whatsapp_consent, public.campaign_whatsapp_outreach FROM PUBLIC, anon, authenticated;
GRANT UPDATE ON public.campaign_whatsapp_outreach TO service_role;

CREATE FUNCTION public.creator_whatsapp_preference(opt_in boolean DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    actor uuid := auth.uid();
    verified_phone text;
BEGIN
    IF actor IS NULL OR NOT public.has_role(actor, 'influencer'::public.app_role) THEN
        RAISE EXCEPTION 'Creator access required' USING ERRCODE = '42501';
    END IF;
    IF opt_in IS FALSE THEN
        DELETE FROM public.creator_whatsapp_consent c WHERE c.user_id = actor;
        RETURN false;
    END IF;
    SELECT regexp_replace(u.phone, '[^0-9]', '', 'g') INTO verified_phone
    FROM auth.users u WHERE u.id = actor AND u.phone_confirmed_at IS NOT NULL;
    IF opt_in IS TRUE THEN
        IF verified_phone IS NULL OR verified_phone !~ '^[1-9][0-9]{7,14}$' THEN
            RAISE EXCEPTION 'Verify your WhatsApp phone number before opting in';
        END IF;
        INSERT INTO public.creator_whatsapp_consent (user_id, phone)
        VALUES (actor, verified_phone) ON CONFLICT (user_id) DO UPDATE
          SET phone = EXCLUDED.phone, granted_at = now();
        RETURN true;
    END IF;
    RETURN EXISTS (SELECT 1 FROM public.creator_whatsapp_consent c
        WHERE c.user_id = actor AND c.phone = verified_phone);
END;
$$;
REVOKE ALL ON FUNCTION public.creator_whatsapp_preference(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_whatsapp_preference(boolean) TO authenticated;

CREATE FUNCTION public.reserve_campaign_whatsapp(actor uuid, target_campaign uuid, applications uuid[])
RETURNS TABLE (outreach_id uuid, phone text, campaign_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    brief public.campaigns%ROWTYPE;
BEGIN
    IF cardinality(applications) NOT BETWEEN 1 AND 10 OR actor IS NULL THEN
        RAISE EXCEPTION 'Select between 1 and 10 creators';
    END IF;
    SELECT c.* INTO brief
    FROM public.campaigns c JOIN public.brand_profiles b ON b.id = c.brand_id
    LEFT JOIN public.agency_profiles a ON a.id = b.agency_id
    WHERE c.id = target_campaign AND c.status = 'active' AND c.managed_by_dotfluence IS NOT TRUE
      AND c.transfer_request_status IS DISTINCT FROM 'pending'
      AND (b.user_id = actor AND public.has_role(actor, 'brand'::public.app_role)
        OR a.user_id = actor AND public.has_role(actor, 'agency'::public.app_role));
    IF NOT FOUND THEN RAISE EXCEPTION 'Campaign is unavailable' USING ERRCODE = '42501'; END IF;
    RETURN QUERY WITH targets AS (
        SELECT DISTINCT p.user_id, consent.phone
        FROM public.campaign_influencers ci
        JOIN public.influencer_profiles p ON p.id = ci.influencer_id AND p.is_blocked IS NOT TRUE
        JOIN auth.users u ON u.id = p.user_id AND u.phone_confirmed_at IS NOT NULL
        JOIN public.creator_whatsapp_consent consent ON consent.user_id = u.id
            AND consent.phone = regexp_replace(u.phone, '[^0-9]', '', 'g')
        WHERE ci.campaign_id = brief.id AND ci.id = ANY(applications)
    ), reserved AS (
        INSERT INTO public.campaign_whatsapp_outreach AS o (campaign_id, recipient_id, requested_by)
        SELECT brief.id, t.user_id, actor FROM targets t
        ON CONFLICT (campaign_id, recipient_id) DO NOTHING
        RETURNING o.id, o.recipient_id
    )
    SELECT r.id, t.phone, brief.name FROM reserved r JOIN targets t ON t.user_id = r.recipient_id;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_campaign_whatsapp(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_campaign_whatsapp(uuid, uuid, uuid[]) TO service_role;
