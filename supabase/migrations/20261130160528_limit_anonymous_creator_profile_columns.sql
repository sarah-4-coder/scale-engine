-- The public media kit uses this explicit projection. RLS still controls visible rows.
REVOKE SELECT ON TABLE public.influencer_profiles FROM anon;
GRANT SELECT (
    id, instagram_handle, followers_count, niches, bio, profile_image_url,
    media_kit_bio, city, state, full_name, services, portfolio_theme, media_kit_enabled
) ON TABLE public.influencer_profiles TO anon;
