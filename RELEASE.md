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

## Workspace and verified funding update

Production already records the workspace migration as version `20261130201957` under `agency_workspace_campaign_access`. Deploy the compatible frontend to expose the roster assignment flow. The roster matcher accepts registered creators with matching phone and Instagram handle, existing campaign relationships, or an agency-owned profile. Unmatched rows remain in the roster.

Keep VITE_ENABLE_RAZORPAY and ENABLE_RAZORPAY unset until live Razorpay funding is verified. Apply the verified-funding migration before enabling checkout. Deploy create-razorpay-order and razorpay-webhook with their shared razorpayFunding module. Configure the signed payment.captured webhook and a live key pair in the provider and server environments. On the browser only set the publishable key. Verify checkout and webhook confirmation, exact captured amount, replay handling, and the funded campaign display in a controlled environment. A provider order that never finished initializing requires reconciliation by its reservation receipt before another payment is attempted.

Automatic payouts use separate VITE_ENABLE_RAZORPAY_PAYOUTS and ENABLE_RAZORPAY_PAYOUTS flags and remain disabled. The funding ledger records verified money received. Confirm that the configured provider arrangement supports the escrow terms before advertising live escrow.

With a Razorpay test publishable key, campaign funding actions open Razorpay Checkout in Test Mode. Deploy create-razorpay-test-order and configure the matching RAZORPAY_TEST_KEY_ID and RAZORPAY_TEST_KEY_SECRET as Supabase secrets. Legacy RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET work when the ID is a test key. Test payments create no campaign ledger entries or payouts.

## Workspace launch

- Production already records workspace agreements and notifications as `20261130211717`, email outbox as `20261130212145`, WhatsApp outreach as `20261130212823`, and campaign publication notifications as `20261130212931`. Match by migration name when reconciling the local files with production history.
- The protected `send-notification-emails` worker is deployed and `RESEND_API_KEY` exists. Confirm that `NOTIFICATION_EMAIL_FROM` or its default `notifications@dotfluence.in` uses a verified Resend sender. Recurring execution remains disabled pending approval of the authenticated scheduler and credential storage. Verify delivery to an authorized test inbox before rollout.
- The `send-campaign-whatsapp` endpoint is deployed with JWT verification. Set the WhatsApp Business phone number ID, access token, supported Graph API version, approved campaign template name, and template language as `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_CAMPAIGN_TEMPLATE`, and `WHATSAPP_CAMPAIGN_TEMPLATE_LANGUAGE`. The template takes one body parameter for the campaign name. Keep `VITE_WHATSAPP_DIRECT_ENABLED` disabled until the sender, approved template, opt-out handling, and test delivery are verified.
