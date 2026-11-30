CREATE POLICY "Admins can create campaign notifications" ON public.notifications
FOR INSERT TO authenticated WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'::public.app_role));

CREATE TABLE public.notification_email_outbox (
    notification_id uuid PRIMARY KEY REFERENCES public.notifications(id) ON DELETE CASCADE,
    attempts integer NOT NULL DEFAULT 0,
    available_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    failed_at timestamptz
);
ALTER TABLE public.notification_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_email_outbox FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.notification_email_outbox TO service_role;

CREATE FUNCTION public.enqueue_notification_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
    IF NEW.type IN ('workspace_campaign_activity', 'media_kit_lead', 'campaign_offer', 'campaign_revision', 'campaign_payout')
       OR (NEW.role = 'influencer' AND NEW.metadata->>'creator_section' IN ('offer','content','payout')) THEN
        INSERT INTO public.notification_email_outbox (notification_id) VALUES (NEW.id);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_notification_email() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enqueue_notification_email AFTER INSERT ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.enqueue_notification_email();

CREATE FUNCTION public.valid_notification_worker(worker_token text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets
        WHERE name = 'dotfluence_notification_worker' AND decrypted_secret = worker_token);
$$;

CREATE FUNCTION public.claim_notification_emails()
RETURNS TABLE(notification_id uuid, attempt integer, email text, subject text, body text)
LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$
    WITH batch AS (
        SELECT o.notification_id FROM public.notification_email_outbox o
        WHERE o.sent_at IS NULL AND o.failed_at IS NULL AND o.available_at <= now()
        ORDER BY o.available_at, o.notification_id
        LIMIT 5 FOR UPDATE SKIP LOCKED
    ), claimed AS (
        UPDATE public.notification_email_outbox o
        SET attempts = o.attempts + 1, available_at = now() + interval '10 minutes'
        FROM batch WHERE o.notification_id = batch.notification_id
        RETURNING o.notification_id, o.attempts
    )
    SELECT claimed.notification_id, claimed.attempts, CASE WHEN u.email_confirmed_at IS NOT NULL THEN u.email END,
           n.title, n.message
    FROM claimed
    JOIN public.notifications n ON n.id = claimed.notification_id
    JOIN auth.users u ON u.id = n.user_id;
$$;
REVOKE ALL ON FUNCTION public.valid_notification_worker(text), public.claim_notification_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.valid_notification_worker(text), public.claim_notification_emails() TO service_role;
CREATE FUNCTION public.notify_campaign_admin_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    notice text;
    target_campaign uuid;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF NOT EXISTS (SELECT 1 FROM public.influencer_profiles p
            WHERE p.id = OLD.influencer_id AND p.user_id = auth.uid()) THEN RETURN OLD; END IF;
        notice := 'Creator left a campaign';
        target_campaign := OLD.campaign_id;
    ELSE
        IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
        notice := CASE NEW.status WHEN 'accepted' THEN 'Creator accepted a campaign offer'
            WHEN 'influencer_negotiated' THEN 'Creator requested a new rate'
            WHEN 'content_posted' THEN 'Creator submitted content' END;
        target_campaign := NEW.campaign_id;
    END IF;
    IF notice IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, role, type, title, message, metadata, is_read)
        SELECT c.admin_user_id, 'admin', 'admin_campaign_activity', notice, c.name,
            jsonb_build_object('campaign_id', c.id), false
        FROM public.campaigns c WHERE c.id = target_campaign AND c.admin_user_id IS NOT NULL
            AND c.admin_user_id IS DISTINCT FROM auth.uid();
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_campaign_admin_activity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_campaign_admin_activity AFTER UPDATE OF status OR DELETE ON public.campaign_influencers
FOR EACH ROW EXECUTE FUNCTION public.notify_campaign_admin_activity();
