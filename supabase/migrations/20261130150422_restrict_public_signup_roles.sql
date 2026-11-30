-- Public signup can choose a product role. Admin roles are assigned separately.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    signup_role public.app_role;
    display_name text;
BEGIN
    signup_role := CASE
        WHEN nullif(NEW.phone, '') IS NOT NULL THEN 'influencer'
        WHEN NEW.raw_user_meta_data->>'role' = 'brand' THEN 'brand'
        WHEN NEW.raw_user_meta_data->>'role' = 'agency' THEN 'agency'
        ELSE 'influencer'
    END::public.app_role;
    display_name := coalesce(
        nullif(trim(NEW.raw_user_meta_data->>'full_name'), ''),
        'User ' || substr(NEW.id::text, 1, 8)
    );

    INSERT INTO public.profiles (user_id, full_name)
    VALUES (NEW.id, display_name)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, signup_role)
    ON CONFLICT (user_id, role) DO NOTHING;

    IF signup_role = 'influencer' AND nullif(NEW.phone, '') IS NULL THEN
        INSERT INTO public.influencer_profiles (user_id, phone_number, full_name, email)
        VALUES (NEW.id, NULL, display_name, NEW.email)
        ON CONFLICT (user_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;
