import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (Deno.env.get('ENABLE_RAZORPAY') !== 'true' || !Deno.env.get('RAZORPAY_KEY_ID')?.startsWith('rzp_live_')) {
    return Response.json({ error: 'Online payments are unavailable' }, { status: 503, headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    );

    // Verify user is authenticated
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      throw new Error('Unauthorized');
    }

    // 1. Fetch Request Info
    const { amount, contractId, type, campaignId } = await req.json();

    if (!amount || (!contractId && type !== 'merchant_funding_batch')) {
      throw new Error('Missing amount or contractId');
    }

    const serverKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serverKey) throw new Error('Payment service credentials are unavailable');
    const server = createClient(Deno.env.get('SUPABASE_URL') ?? '', serverKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: roles, error: roleError } = await server.from('user_roles').select('role').eq('user_id', user.id);
    if (roleError) throw new Error('Could not verify funding access');
    const isAdmin = roles?.some(row => row.role === 'admin');
    const isAgency = roles?.some(row => row.role === 'agency');
    const isBrand = roles?.some(row => row.role === 'brand');
    if (!isAdmin && !isAgency && !isBrand) throw new Error('Unauthorized');

    let fundingCampaignId = campaignId;
    let influencerId: string | undefined;
    let payoutAmount = 0;

    if (contractId) {
      const { data: application, error } = await server.from('campaign_influencers')
        .select('campaign_id, influencer_id, final_payout').eq('id', contractId).single();
      if (error || !application) throw new Error('Campaign funding record is unavailable');
      fundingCampaignId = application.campaign_id;
      influencerId = application.influencer_id;
      payoutAmount = application.final_payout || 0;
    }

    if (!fundingCampaignId) throw new Error('Campaign is required');
    const { data: campaign, error: campaignError } = await server.from('campaigns')
      .select('id, brand_id, brand_user_id').eq('id', fundingCampaignId).single();
    if (campaignError || !campaign) throw new Error('Campaign is unavailable');

    if (!isAdmin) {
      const { data: workspace, error } = campaign.brand_id
        ? await server.from('brand_profiles').select('user_id, agency_id').eq('id', campaign.brand_id).maybeSingle()
        : { data: null, error: null };
      if (error) throw new Error('Could not verify funding access');
      const ownsCampaign = (isBrand || isAgency) &&
        (workspace?.user_id === user.id || (!workspace && campaign.brand_user_id === user.id));
      if (!ownsCampaign) {
        if (!isAgency || !workspace?.agency_id) throw new Error('Unauthorized');
        const { data: agency, error: agencyError } = await server.from('agency_profiles')
          .select('id').eq('id', workspace.agency_id).eq('user_id', user.id).maybeSingle();
        if (agencyError || !agency) throw new Error('Unauthorized');
      }
    }

    let influencer = null;
    if (influencerId) {
      const { data, error } = await server.from('influencer_profiles')
        .select('full_name, razorpay_account_id, account_number, ifsc_code, bank_account_name, upi_id, bank_account_number, bank_ifsc_code')
        .eq('id', influencerId).maybeSingle();
      if (error) throw new Error('Could not load payout details');
      influencer = data ? {
        ...data,
        account_number: data.account_number || data.bank_account_number,
        ifsc_code: data.ifsc_code || data.bank_ifsc_code,
      } : null;
    }

    const receiptId = contractId
      ? 'receipt_' + contractId.substring(0, 10)
      : 'batch_' + fundingCampaignId.substring(0, 10) + '_' + Date.now();

    // Razorpay Keys from edge function environment
    const key_id = Deno.env.get('RAZORPAY_KEY_ID');
    const key_secret = Deno.env.get('RAZORPAY_KEY_SECRET');

    if (!key_id || !key_secret) {
      throw new Error('Razorpay keys not configured');
    }

    const authHeader = 'Basic ' + btoa(`${key_id}:${key_secret}`);

    let razorpayAccountId = influencer?.razorpay_account_id;

    // 2. AUTOMATED ONBOARDING: Create Linked Account if missing
    if (influencer && !razorpayAccountId && (influencer.account_number || influencer.upi_id)) {
      console.log(`Creating Razorpay Linked Account for ${influencer.full_name}...`);
      
      const accountPayload: any = {
        type: "route",
        reference_id: `influencer_${influencerId?.substring(0, 8)}`,
        business_type: "individual",
        contact_name: influencer.bank_account_name || influencer.full_name,
        profile: {
          category: "entertainment",
          subcategory: "social_media_influencer",
          addresses: {
             registered: {
                street1: "Influencer Location",
                city: "City",
                state: "ST",
                postal_code: "000000",
                country: "IN"
             }
          }
        }
      };

      // Add Bank Account OR UPI
      if (influencer.account_number && influencer.ifsc_code) {
        accountPayload.legal_name = influencer.bank_account_name || influencer.full_name;
      }

      const accResponse = await fetch('https://api.razorpay.com/v1/accounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader,
        },
        body: JSON.stringify(accountPayload)
      });

      if (accResponse.ok) {
        const accData = await accResponse.json();
        razorpayAccountId = accData.id;

        // Save to DB
        await server.from('influencer_profiles').update({ razorpay_account_id: razorpayAccountId }).eq('id', influencerId);

        // Link Stakeholder/Bank Account to the new account
        // Note: In production, you'd call /accounts/{id}/stakeholders and /accounts/{id}/bank_accounts
        // For now, we assume the account is created. Full KYC flow is deeper, but this starts the process.
      } else {
        console.error("Failed to create Razorpay account:", await accResponse.text());
      }
    }

    // 3. Create Order with Transfers (Split Payment)
    const orderBody: any = {
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt: receiptId,
      notes: {
        contractId: contractId || 'batch',
        campaignId: fundingCampaignId,
        userId: user.id
      }
    };

    if (razorpayAccountId && payoutAmount > 0) {
      orderBody.transfers = [
        {
          account: razorpayAccountId,
          amount: Math.round(payoutAmount * 100),
          currency: 'INR',
          on_hold: false
        }
      ];
    }

    const razorpayResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader,
      },
      body: JSON.stringify(orderBody)
    });

    if (!razorpayResponse.ok) {
      const errorData = await razorpayResponse.json();
      throw new Error(`Razorpay error: ${JSON.stringify(errorData)}`);
    }

    const orderData = await razorpayResponse.json();

    return new Response(JSON.stringify(orderData), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error) {
    console.error("Edge function error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    });
  }
});
