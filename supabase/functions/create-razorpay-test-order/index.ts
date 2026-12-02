import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isCapturedPayment, validSignature } from "../_shared/razorpayFunding.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: object, status = 200) => Response.json(body, { status, headers: corsHeaders });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return json({ error: "Unauthorized" }, 401);
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return json({ error: "Payment services are unavailable" }, 503);

  const server = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await server.auth.getUser(token);
  if (authError || !user) return json({ error: "Unauthorized" }, 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);
  const testKey = Deno.env.get("RAZORPAY_TEST_KEY_ID");
  const providerKey = testKey ?? Deno.env.get("RAZORPAY_KEY_ID");
  const secret = Deno.env.get(testKey ? "RAZORPAY_TEST_KEY_SECRET" : "RAZORPAY_KEY_SECRET");
  if (!secret || !providerKey?.startsWith("rzp_test_")) {
    return json({ error: "Razorpay Test Mode credentials are missing." }, 503);
  }
  const headers = { Authorization: "Basic " + btoa(providerKey + ":" + secret), "Content-Type": "application/json" };

  try {
    const { data: roles, error: roleError } = await server.from("user_roles").select("role")
      .eq("user_id", user.id).in("role", ["admin", "brand", "agency"]).limit(1);
    if (roleError || !roles?.length) return json({ error: "Workspace access required" }, 403);

    if (body.action === "confirm") {
      const { orderId, paymentId, signature } = body;
      if (typeof orderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(orderId)
          || typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
        return json({ error: "Invalid test payment reference" }, 400);
      }

      const orderResponse = await fetch("https://api.razorpay.com/v1/orders/" + orderId, {
        headers, signal: AbortSignal.timeout(10_000),
      });
      const order = orderResponse.ok ? await orderResponse.json() : null;
      if (order?.id !== orderId || order.notes?.dotfluence_test_payer !== user.id) {
        return json({ error: "Test order unavailable" }, 404);
      }
      if (!await validSignature(order.id + "|" + paymentId, signature, secret)) {
        return json({ error: "Invalid test payment signature" }, 400);
      }

      const response = await fetch("https://api.razorpay.com/v1/payments/" + paymentId, {
        headers, signal: AbortSignal.timeout(10_000),
      });
      const payment = response.ok ? await response.json() : null;
      const confirmed = isCapturedPayment(payment) && payment.id === paymentId
        && payment.order_id === order.id && payment.amount === order.amount;
      if (!confirmed) return json({ status: "pending" });
      const { data: receipt, error: readError } = await server.from("campaign_checkout_receipts")
        .select("payment_id, amount_paise").eq("order_id", orderId).eq("payer_id", user.id).maybeSingle();
      if (readError) throw readError;
      if (receipt) {
        if (Number(receipt.amount_paise) !== payment.amount || (receipt.payment_id && receipt.payment_id !== paymentId)) {
          return json({ error: "Payment does not match the campaign receipt." }, 409);
        }
        if (!receipt.payment_id) {
          const { error: saveError } = await server.from("campaign_checkout_receipts")
            .update({ payment_id: paymentId, confirmed_at: new Date().toISOString() })
            .eq("order_id", orderId).eq("payer_id", user.id).is("payment_id", null);
          if (saveError) throw saveError;
        }
      }
      return json({ status: "test_confirmed", campaignRecorded: Boolean(receipt) });
    }

    let quote: { campaign_id: string; amount_paise: number; allocations: Record<string, unknown> } | null = null;
    if (body.applicationIds !== undefined) {
      const caller = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: "Bearer " + token } },
      });
      const { data, error } = await caller.rpc("quote_campaign_checkout", { applications: body.applicationIds });
      if (error || !data?.campaign_id) return json({ error: "Select eligible completed creators from the same campaign." }, 400);
      quote = data;
    }
    const amount = quote?.amount_paise ?? body.amountPaise;
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 100_000_000) {
      return json({ error: "The test amount must be between ₹1 and ₹10,00,000." }, 400);
    }
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST", headers, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ amount, currency: "INR", notes: { dotfluence_test_payer: user.id } }),
    });
    const order = response.ok ? await response.json() : null;
    if (typeof order?.id !== "string" || !/^order_[A-Za-z0-9]+$/.test(order.id)
        || order.amount !== amount || order.currency !== "INR") {
      return json({ error: "Razorpay couldn’t create the test order. Check the Test Mode key pair." }, 502);
    }
    if (quote) {
      const { error: saveError } = await server.from("campaign_checkout_receipts").insert({
        order_id: order.id, payer_id: user.id, campaign_id: quote.campaign_id,
        application_ids: body.applicationIds, amount_paise: amount, allocations: quote.allocations,
      });
      if (saveError) throw saveError;
    }
    return json({ id: order.id, amount: order.amount, currency: order.currency, keyId: providerKey });
  } catch (error) {
    console.error("Test funding request failed:", error instanceof Error ? error.message : "Database operation did not complete");
    return json({ error: "Razorpay couldn’t complete the test funding request." }, 502);
  }
});
