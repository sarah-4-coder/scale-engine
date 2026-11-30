CREATE OR REPLACE FUNCTION public.notify_creator_campaign_action()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    recipient uuid;
    campaign_name text;
    notice_type text;
    notice_title text;
    section text;
BEGIN
    IF NEW.status = 'admin_negotiated'
       AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.requested_payout IS DISTINCT FROM NEW.requested_payout) THEN
        notice_type := 'negotiation_countered';
        notice_title := 'New campaign offer';
        section := 'offer';
    ELSIF NEW.status = 'content_rejected' AND OLD.status IS DISTINCT FROM NEW.status THEN
        notice_type := 'content_rejected';
        notice_title := 'Content needs changes';
        section := 'content';
    ELSE
        RETURN NEW;
    END IF;

    SELECT user_id INTO recipient FROM public.influencer_profiles WHERE id = NEW.influencer_id;
    IF recipient IS NULL OR recipient = auth.uid() THEN RETURN NEW; END IF;
    SELECT name INTO campaign_name FROM public.campaigns WHERE id = NEW.campaign_id;

    INSERT INTO public.notifications (user_id, role, type, title, message, metadata, is_read)
    VALUES (recipient, 'influencer', notice_type, notice_title, coalesce(campaign_name, 'Campaign'),
            jsonb_build_object('campaign_id', NEW.campaign_id, 'creator_section', section), false);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_creator_campaign_action() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_creator_campaign_action ON public.campaign_influencers;
CREATE TRIGGER notify_creator_campaign_action
AFTER UPDATE OF status, requested_payout ON public.campaign_influencers
FOR EACH ROW EXECUTE FUNCTION public.notify_creator_campaign_action();

CREATE OR REPLACE FUNCTION public.notify_creator_recorded_payout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    recipient uuid;
    campaign_name text;
BEGIN
    IF NEW.type IS DISTINCT FROM 'influencer_payout' OR NEW.status IS DISTINCT FROM 'completed' THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
    END IF;
    IF NEW.contract_id IS NULL OR NEW.campaign_id IS NULL THEN RETURN NEW; END IF;

    SELECT user_id INTO recipient FROM public.influencer_profiles WHERE id = NEW.influencer_id;
    IF recipient IS NULL THEN RETURN NEW; END IF;
    SELECT name INTO campaign_name FROM public.campaigns WHERE id = NEW.campaign_id;

    IF NOT EXISTS (
        SELECT 1 FROM public.notifications
        WHERE user_id = recipient AND type = 'campaign_payout_recorded'
          AND metadata->>'application_id' = NEW.contract_id::text
    ) THEN
        INSERT INTO public.notifications (user_id, role, type, title, message, metadata, is_read)
        VALUES (recipient, 'influencer', 'campaign_payout_recorded', 'Campaign payout recorded',
                coalesce(campaign_name, 'Campaign'),
                jsonb_build_object('campaign_id', NEW.campaign_id, 'application_id', NEW.contract_id, 'creator_section', 'payout'), false);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_creator_recorded_payout() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_creator_recorded_payout ON public.transactions;
CREATE TRIGGER notify_creator_recorded_payout
AFTER INSERT OR UPDATE OF status ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.notify_creator_recorded_payout();
