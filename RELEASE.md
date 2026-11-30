# Dotfluence release

## Scope

- Scale Engine and the marketing site deploy independently. Confirm the platform routes before deploying the landing links.
- Leave VITE_ENABLE_RAZORPAY and ENABLE_RAZORPAY unset. Demo keys cannot enable online funding, automated payouts, or payment webhooks. Existing manual payout recording and historical payment displays remain available.

## Preview checks

Use synthetic accounts in an isolated Supabase project. The local frontend currently uses production Supabase.

1. Complete creator signup, sign-in, profile setup, niche matching, and direct application.
2. Open an agency invitation, verify its phone, and confirm the application appears for the creator and authorized campaign operators.
3. Check brand onboarding, agency client creation and switching, and admin campaign CRM.
4. Verify public media kits, owner-only creator payout reads, and the admin manual payout dialog. Confirm unrelated users cannot read payout details.
5. Confirm offer and revision notifications open the relevant campaign action.

## Production order

1. Confirm the Vercel production branch and capture the current Supabase schema and permissions. Production had no recorded migration history when reviewed. Apply only the listed migrations.
2. Deploy the Razorpay Edge Functions with the server flag unset. Deploy the compatible Scale Engine frontend before restricting old database reads, then deploy the landing site.
3. Apply and record these reviewed migrations in timestamp order:
   - 20261130150422_restrict_public_signup_roles.sql
   - 20261130154951_creator_campaign_action_notifications.sql
   - 20261130160528_limit_anonymous_creator_profile_columns.sql
   - 20261130161354_enforce_creator_application_eligibility.sql
   - 20261130161920_isolate_creator_payout_details.sql
4. Recheck public media kits, eligible applications, verified invitations, and creator and admin payout access.
5. Deploy fetch-instagram-followers separately. Meta Business Discovery needs META_INSTAGRAM_ACCOUNT_ID, META_INSTAGRAM_ACCESS_TOKEN, and META_GRAPH_API_VERSION. Manual entry remains available.

Signed-in creator email and phone access requires a separate rollout because brand and agency outreach still uses those fields.
