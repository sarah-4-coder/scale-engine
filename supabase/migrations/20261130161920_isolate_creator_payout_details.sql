-- Keep payout columns on the existing table for the server-side payout workers.
-- Browsers use the caller-checked RPC below. Contact fields remain available for campaign outreach.
CREATE OR REPLACE FUNCTION public.read_creator_payout_details(creator_ids uuid[] DEFAULT NULL)
RETURNS TABLE (
    id uuid, upi_id text, bank_name text, bank_account_name text, account_number text,
    ifsc_code text, razorpay_account_id text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
    SELECT creator.id, creator.upi_id, creator.bank_name, creator.bank_account_name,
        coalesce(nullif(creator.account_number, ''), creator.bank_account_number),
        coalesce(nullif(creator.ifsc_code, ''), creator.bank_ifsc_code),
        creator.razorpay_account_id
    FROM public.influencer_profiles AS creator
    WHERE auth.uid() IS NOT NULL
      AND (
        (creator_ids IS NULL AND creator.user_id = auth.uid())
        OR (creator_ids IS NOT NULL AND creator.id = ANY(creator_ids)
            AND (creator.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role)))
      );
$$;
REVOKE ALL ON FUNCTION public.read_creator_payout_details(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_creator_payout_details(uuid[]) TO authenticated;

DO $$
DECLARE
    readable_columns text;
BEGIN
    REVOKE SELECT ON TABLE public.influencer_profiles FROM PUBLIC, authenticated;
    REVOKE SELECT (upi_id, bank_name, bank_account_name, account_number, ifsc_code,
        bank_account_number, bank_ifsc_code, razorpay_account_id)
        ON TABLE public.influencer_profiles FROM PUBLIC, anon, authenticated;
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO readable_columns
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'influencer_profiles'
      AND column_name NOT IN ('upi_id', 'bank_name', 'bank_account_name', 'account_number',
          'ifsc_code', 'bank_account_number', 'bank_ifsc_code', 'razorpay_account_id');
    EXECUTE 'GRANT SELECT (' || readable_columns || ') ON public.influencer_profiles TO authenticated';
END;
$$;
