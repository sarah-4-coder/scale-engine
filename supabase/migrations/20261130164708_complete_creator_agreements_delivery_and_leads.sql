CREATE OR REPLACE FUNCTION public.sign_creator_agreement(application_id uuid, expected_text text)
RETURNS TABLE (contract_text text, signed_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    participant public.campaign_influencers%ROWTYPE;
    agreement public.contracts%ROWTYPE;
BEGIN
    SELECT app.* INTO participant FROM public.campaign_influencers app
    JOIN public.influencer_profiles creator ON creator.id = app.influencer_id
    WHERE app.id = application_id AND creator.user_id = auth.uid() AND creator.is_blocked IS NOT TRUE
    FOR UPDATE OF app;
    IF NOT FOUND THEN RAISE EXCEPTION 'Application is unavailable' USING ERRCODE = '42501'; END IF;

    SELECT c.* INTO agreement FROM public.contracts c
    WHERE c.campaign_id = participant.campaign_id AND c.influencer_id = participant.influencer_id
      AND (c.campaign_influencer_id IS NULL OR c.campaign_influencer_id = participant.id)
    ORDER BY (c.campaign_influencer_id IS NOT NULL) DESC, c.created_at DESC
    LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agreement is unavailable'; END IF;

    IF agreement.status IS DISTINCT FROM 'signed' THEN
        IF agreement.status IS DISTINCT FROM 'pending_signature'
            OR participant.status NOT IN ('shortlisted','accepted','product_sent')
            OR nullif(btrim(agreement.contract_text), '') IS NULL
            OR agreement.contract_text IS DISTINCT FROM expected_text THEN
            RAISE EXCEPTION 'Agreement changed or is not ready to sign';
        END IF;
        UPDATE public.contracts c SET status = 'signed', signed_at = now(),
            updated_at = now(), campaign_influencer_id = participant.id
        WHERE c.id = agreement.id RETURNING c.* INTO agreement;
    END IF;

    UPDATE public.campaign_influencers a SET contract_signed = true WHERE a.id = participant.id;
    RETURN QUERY SELECT agreement.contract_text, agreement.signed_at;
END;
$$;
REVOKE ALL ON FUNCTION public.sign_creator_agreement(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sign_creator_agreement(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.confirm_creator_barter_delivery(application_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
    UPDATE public.campaign_influencers AS app
    SET barter_delivery_status = 'received'
    FROM public.campaigns campaign, public.influencer_profiles creator
    WHERE app.id = application_id AND campaign.id = app.campaign_id AND campaign.type = 'barter'
      AND creator.id = app.influencer_id AND creator.user_id = auth.uid() AND creator.is_blocked IS NOT TRUE
      AND app.status = 'product_sent' AND coalesce(app.barter_delivery_status, 'pending') IN ('pending','shipped','received');
    IF NOT FOUND THEN RAISE EXCEPTION 'Delivery cannot be confirmed for this application' USING ERRCODE = '42501'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_creator_barter_delivery(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_creator_barter_delivery(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_creator_of_media_kit_lead()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
    INSERT INTO public.notifications(user_id,role,type,title,message,metadata,is_read)
    SELECT creator.user_id, 'influencer', 'media_kit_lead', 'New media kit inquiry',
        left(NEW.brand_name, 120), jsonb_build_object('lead_id', NEW.id), false
    FROM public.influencer_profiles creator
    WHERE creator.id = NEW.influencer_id AND creator.user_id IS NOT NULL AND creator.media_kit_enabled IS TRUE;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_creator_of_media_kit_lead() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_creator_of_media_kit_lead ON public.media_kit_leads;
CREATE TRIGGER notify_creator_of_media_kit_lead
AFTER INSERT ON public.media_kit_leads FOR EACH ROW EXECUTE FUNCTION public.notify_creator_of_media_kit_lead();
