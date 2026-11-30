CREATE TABLE public.campaign_funding_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES public.campaigns(id),
    payer_id uuid NOT NULL REFERENCES auth.users(id),
    amount_paise bigint NOT NULL CHECK (amount_paise > 0),
    provider_order_id text UNIQUE,
    provider_payment_id text UNIQUE,
    funded_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.campaign_funding_items (
    application_id uuid PRIMARY KEY REFERENCES public.campaign_influencers(id),
    funding_id uuid NOT NULL REFERENCES public.campaign_funding_orders(id) ON DELETE CASCADE
);
CREATE INDEX ON public.campaign_funding_items(funding_id);
ALTER TABLE public.campaign_funding_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_funding_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_funding_orders, public.campaign_funding_items FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_funding_orders, public.campaign_funding_items TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_campaign_funding(actor uuid, application_ids uuid[])
RETURNS TABLE (funding_id uuid, amount_paise bigint, provider_order_id text, reused boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    target public.campaigns%ROWTYPE;
    existing_order public.campaign_funding_orders%ROWTYPE;
    existing_id uuid;
    number_of_apps integer;
    prepared_amount bigint;
    created_id uuid;
    count_reserved integer;
    is_admin boolean := public.has_role(actor, 'admin'::public.app_role);
BEGIN
    IF actor IS NULL OR coalesce(cardinality(application_ids),0) NOT BETWEEN 1 AND 100 OR
       cardinality(application_ids) <> (SELECT count(DISTINCT id) FROM unnest(application_ids) AS input(id)) THEN
        RAISE EXCEPTION 'Choose between 1 and 100 unique applications';
    END IF;

    SELECT campaign.* INTO target FROM public.campaigns campaign
    JOIN public.campaign_influencers app ON app.campaign_id = campaign.id
    WHERE app.id = application_ids[1] FOR UPDATE OF campaign;
    IF NOT FOUND THEN RAISE EXCEPTION 'Campaign unavailable'; END IF;
    IF NOT is_admin AND NOT EXISTS (
        SELECT 1 FROM public.brand_profiles brand
        LEFT JOIN public.agency_profiles agency ON agency.id = brand.agency_id
        WHERE brand.id = target.brand_id AND (
            (brand.user_id = actor AND (public.has_role(actor, 'brand'::public.app_role) OR public.has_role(actor, 'agency'::public.app_role)))
            OR (agency.user_id = actor AND public.has_role(actor, 'agency'::public.app_role))
        )
    ) THEN RAISE EXCEPTION 'Campaign access required' USING ERRCODE = '42501'; END IF;
    IF (NOT is_admin AND (target.managed_by_dotfluence IS TRUE OR target.transfer_request_status = 'pending'))
       OR target.type = 'barter' THEN RAISE EXCEPTION 'Campaign is unavailable for online funding'; END IF;

    SELECT item.funding_id INTO existing_id FROM public.campaign_funding_items item
    WHERE item.application_id = ANY(application_ids) LIMIT 1;
    IF existing_id IS NOT NULL THEN
        SELECT * INTO existing_order FROM public.campaign_funding_orders orders WHERE orders.id = existing_id;
        SELECT count(*) INTO count_reserved FROM public.campaign_funding_items item
        WHERE item.funding_id = existing_id AND item.application_id = ANY(application_ids);
        IF existing_order.payer_id <> actor OR existing_order.funded_at IS NOT NULL
           OR count_reserved <> cardinality(application_ids)
           OR count_reserved <> (SELECT count(*) FROM public.campaign_funding_items item WHERE item.funding_id = existing_id) THEN
            RAISE EXCEPTION 'Some applications already have a funding order';
        END IF;
        RETURN QUERY SELECT existing_order.id, existing_order.amount_paise, existing_order.provider_order_id, true;
        RETURN;
    END IF;

    SELECT count(*)::integer,
           sum((payout + round(payout * coalesce(target.platform_fee_percent,
                 CASE WHEN target.execution_model = 'brand_managed' THEN 17 ELSE 7 END) / 100.0)) * 100)::bigint
    INTO number_of_apps, prepared_amount
    FROM (
        SELECT coalesce(app.final_payout, target.base_payout) AS payout
        FROM public.campaign_influencers app
        WHERE app.id = ANY(application_ids) AND app.campaign_id = target.id
          AND app.status = 'completed' AND coalesce(app.funding_status, 'unfunded') = 'unfunded'
        FOR UPDATE
    ) apps WHERE payout > 0;
    IF number_of_apps <> cardinality(application_ids) OR prepared_amount IS NULL THEN
        RAISE EXCEPTION 'Select approved, unfunded applications from the same campaign';
    END IF;

    INSERT INTO public.campaign_funding_orders(campaign_id, payer_id, amount_paise)
    VALUES (target.id, actor, prepared_amount) RETURNING id INTO created_id;
    INSERT INTO public.campaign_funding_items(application_id, funding_id)
    SELECT id, created_id FROM unnest(application_ids) AS input(id);
    RETURN QUERY SELECT created_id, prepared_amount, NULL::text, false;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_campaign_funding(uuid,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_campaign_funding(uuid,uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.record_captured_campaign_funding(order_reference text, payment_reference text, captured_paise bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
    funding public.campaign_funding_orders%ROWTYPE;
BEGIN
    SELECT * INTO funding FROM public.campaign_funding_orders
    WHERE provider_order_id = order_reference FOR UPDATE;
    IF NOT FOUND OR funding.amount_paise IS DISTINCT FROM captured_paise OR nullif(payment_reference,'') IS NULL THEN
        RAISE EXCEPTION 'Captured payment does not match the funding order';
    END IF;
    IF funding.funded_at IS NOT NULL THEN
        IF funding.provider_payment_id IS DISTINCT FROM payment_reference THEN
            RAISE EXCEPTION 'Funding order already has a different captured payment';
        END IF;
        RETURN;
    END IF;

    UPDATE public.campaign_funding_orders SET provider_payment_id = payment_reference, funded_at = now()
    WHERE id = funding.id;
    UPDATE public.campaign_influencers app SET funding_status = 'funded'
    FROM public.campaign_funding_items item
    WHERE item.funding_id = funding.id AND item.application_id = app.id
      AND coalesce(app.funding_status, 'unfunded') = 'unfunded';
    INSERT INTO public.transactions(user_id, campaign_id, amount, type, status, provider_tx_id, description)
    VALUES (funding.payer_id, funding.campaign_id, captured_paise / 100.0, 'brand_inflow', 'completed',
            payment_reference, 'Verified Razorpay campaign funding');
END;
$$;
REVOKE ALL ON FUNCTION public.record_captured_campaign_funding(text,text,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_captured_campaign_funding(text,text,bigint) TO service_role;

-- A checkout callback in a browser cannot attest capture. Existing admin settlement remains available.
CREATE OR REPLACE FUNCTION creator_security.protect_campaign_funding_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
    IF auth.uid() IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.funding_status IS DISTINCT FROM OLD.funding_status)
       AND (
           NEW.funding_status = 'funded'
           OR (NEW.funding_status = 'settled' AND NOT public.has_role(auth.uid(), 'admin'::public.app_role))
       ) THEN
        RAISE EXCEPTION 'Funding must be confirmed by the payment service' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION creator_security.protect_campaign_funding_state() FROM PUBLIC, authenticated;
CREATE TRIGGER protect_campaign_funding_state
BEFORE INSERT OR UPDATE OF funding_status ON public.campaign_influencers
FOR EACH ROW EXECUTE FUNCTION creator_security.protect_campaign_funding_state();
