CREATE OR REPLACE FUNCTION public.prepare_creator_agreement(application_id uuid)
RETURNS TABLE (contract_text text, signed_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    participant public.campaign_influencers%ROWTYPE;
    brief public.campaigns%ROWTYPE;
    agreement public.contracts%ROWTYPE;
    creator_name text;
    company text;
BEGIN
    SELECT a.* INTO participant FROM public.campaign_influencers a
    JOIN public.influencer_profiles p ON p.id = a.influencer_id
    WHERE a.id = application_id AND p.user_id = auth.uid() AND p.is_blocked IS NOT TRUE
    FOR UPDATE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'Application is unavailable' USING ERRCODE = '42501'; END IF;

    SELECT c.* INTO agreement FROM public.contracts c
    WHERE c.campaign_id = participant.campaign_id AND c.influencer_id = participant.influencer_id
      AND c.campaign_influencer_id = participant.id;
    IF FOUND THEN
        IF agreement.status = 'cancelled' THEN RAISE EXCEPTION 'This agreement was cancelled'; END IF;
        RETURN QUERY SELECT agreement.contract_text, agreement.signed_at;
        RETURN;
    END IF;

    IF participant.status NOT IN ('shortlisted','accepted','product_sent','content_posted','content_rejected','completed','paid') THEN
        RAISE EXCEPTION 'This application is not ready for an agreement';
    END IF;
    SELECT c.* INTO STRICT brief FROM public.campaigns c WHERE c.id = participant.campaign_id;
    SELECT coalesce(nullif(p.full_name, ''), 'Creator') INTO creator_name
      FROM public.influencer_profiles p WHERE p.id = participant.influencer_id;
    SELECT coalesce(nullif(b.company_name, ''), 'Brand') INTO company
      FROM public.brand_profiles b WHERE b.id = brief.brand_id;

    INSERT INTO public.contracts AS c
        (campaign_id, influencer_id, campaign_influencer_id, contract_text, status)
    VALUES (brief.id, participant.influencer_id, participant.id,
        concat_ws(E'\n', 'CAMPAIGN AGREEMENT', 'Campaign: ' || brief.name, 'Brand: ' || coalesce(company, 'Brand'),
            'Creator: ' || creator_name, '', 'Deliverables: ' || brief.deliverables, 'Timeline: ' || brief.timeline,
            CASE WHEN brief.type = 'barter' THEN 'Compensation: Barter collaboration per campaign brief'
                ELSE 'Compensation (INR): ' || coalesce(participant.final_payout, brief.base_payout)::text END),
        'pending_signature')
    ON CONFLICT (campaign_id, influencer_id) DO NOTHING;
    SELECT c.* INTO STRICT agreement FROM public.contracts c
      WHERE c.campaign_id = participant.campaign_id AND c.influencer_id = participant.influencer_id
      AND c.campaign_influencer_id = participant.id;
    RETURN QUERY SELECT agreement.contract_text, agreement.signed_at;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_creator_agreement(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepare_creator_agreement(uuid) TO authenticated;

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
            OR participant.status NOT IN ('shortlisted','accepted','product_sent','content_posted','content_rejected','completed','paid')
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


ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Influencers can accept their own contracts" ON public.contracts;
DROP POLICY IF EXISTS "Influencers can sign own contracts" ON public.contracts;
DROP POLICY IF EXISTS "Influencers can create their own contract drafts" ON public.contracts;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Recipients can read their notifications" ON public.notifications
FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.mark_my_notifications_read(notification_id uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$
    UPDATE public.notifications n SET is_read = true
    WHERE n.user_id = (SELECT auth.uid()) AND n.is_read IS NOT TRUE
      AND (notification_id IS NULL OR n.id = notification_id);
$$;
REVOKE ALL ON FUNCTION public.mark_my_notifications_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_my_notifications_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_workspace_campaign_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    subject text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'applied' OR NEW.source = 'manual_add' THEN RETURN NEW; END IF;
        subject := 'New campaign application';
    ELSIF NEW.contract_signed IS TRUE AND OLD.contract_signed IS DISTINCT FROM TRUE THEN
        subject := 'Creator signed an agreement';
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        subject := CASE NEW.status WHEN 'accepted' THEN 'Creator accepted a campaign offer'
            WHEN 'influencer_negotiated' THEN 'Creator requested a new rate'
            WHEN 'content_posted' THEN 'Creator submitted content' END;
    END IF;
    IF subject IS NULL THEN RETURN NEW; END IF;

    INSERT INTO public.notifications (user_id, role, type, title, message, metadata, is_read)
    SELECT recipient.user_id, recipient.role, 'workspace_campaign_activity', subject, c.name,
        jsonb_build_object('campaign_id', c.id, 'workspace_id', b.id), false
    FROM public.campaigns c JOIN public.brand_profiles b ON b.id = c.brand_id
    LEFT JOIN public.agency_profiles a ON a.id = b.agency_id
    CROSS JOIN LATERAL (
        SELECT DISTINCT ON (user_id) user_id, role FROM
          (VALUES (a.user_id, 'agency'), (b.user_id, 'brand')) AS member(user_id, role)
        WHERE user_id IS NOT NULL AND user_id IS DISTINCT FROM auth.uid()
        ORDER BY user_id, role
    ) recipient
    WHERE c.id = NEW.campaign_id;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_workspace_campaign_activity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_workspace_campaign_activity
AFTER INSERT OR UPDATE OF status, contract_signed ON public.campaign_influencers
FOR EACH ROW EXECUTE FUNCTION public.notify_workspace_campaign_activity();

DO $$
DECLARE relation text;
BEGIN
    FOREACH relation IN ARRAY ARRAY['campaigns','brand_profiles','contracts','notifications'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = relation) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', relation);
        END IF;
    END LOOP;
END;
$$;
