CREATE FUNCTION public.notify_creators_of_published_campaign()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    target_niches text[];
    target_cities text[];
    min_followers bigint;
    max_followers bigint;
BEGIN
    IF NEW.status IS DISTINCT FROM 'active'
       OR NEW.application_deadline < now() THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'active' THEN RETURN NEW; END IF;

    target_niches := CASE WHEN jsonb_typeof(NEW.eligibility->'allowed_niches') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(NEW.eligibility->'allowed_niches')) END;
    IF coalesce(cardinality(target_niches), 0) = 0 THEN target_niches := NEW.niches; END IF;
    target_cities := CASE WHEN jsonb_typeof(NEW.eligibility->'allowed_cities') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(NEW.eligibility->'allowed_cities')) END;
    min_followers := CASE WHEN (NEW.eligibility->>'min_followers') ~ '^[0-9]{1,10}$'
        THEN (NEW.eligibility->>'min_followers')::bigint ELSE 0 END;
    max_followers := CASE WHEN (NEW.eligibility->>'max_followers') ~ '^[0-9]{1,10}$'
        THEN (NEW.eligibility->>'max_followers')::bigint END;

    INSERT INTO public.notifications (user_id, role, type, title, message, metadata, is_read)
    SELECT DISTINCT p.user_id, 'influencer', 'campaign_created', 'New campaign available',
        NEW.name, jsonb_build_object('campaign_id', NEW.id), false
    FROM public.influencer_profiles p
    WHERE p.user_id IS NOT NULL AND p.profile_completed IS TRUE AND p.is_blocked IS NOT TRUE
      AND public.has_role(p.user_id, 'influencer'::public.app_role)
      AND coalesce(p.followers_count, 0) >= min_followers
      AND (max_followers IS NULL OR coalesce(p.followers_count, 0) <= max_followers)
      AND (coalesce(cardinality(target_cities), 0) = 0 OR EXISTS (
          SELECT FROM unnest(target_cities) AS city(value)
          WHERE lower(trim(city.value)) = lower(trim(p.city))
      ))
      AND EXISTS (SELECT FROM unnest(p.niches) AS actual(value)
          WHERE trim(actual.value) <> '' AND (coalesce(cardinality(target_niches), 0) = 0
            OR EXISTS (SELECT FROM unnest(target_niches) AS target(value)
                WHERE lower(trim(target.value)) = lower(trim(actual.value)))))
      AND NOT EXISTS (SELECT FROM public.notifications n WHERE n.user_id = p.user_id
          AND n.type = 'campaign_created' AND n.metadata->>'campaign_id' = NEW.id::text);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_creators_of_published_campaign() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_creators_of_published_campaign AFTER INSERT OR UPDATE OF status ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION public.notify_creators_of_published_campaign();

CREATE INDEX IF NOT EXISTS notification_recipient_created_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_email_pending_idx ON public.notification_email_outbox (available_at, notification_id)
WHERE sent_at IS NULL AND failed_at IS NULL;
