import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isCapturedPayment, validSignature } from "../_shared/razorpayFunding.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: object, status = 200) => Response.json(body, { status, headers: corsHeaders });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const providerKey = Deno.env.get("RAZORPAY_KEY_ID");
  const secret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (Deno.env.get("ENABLE_RAZORPAY") !== "true" || !providerKey?.startsWith("rzp_live_") || !secret) {
    return json({ error: "Online payments are unavailable" }, 503);
  }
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
  const headers = { Authorization: "Basic " + btoa(providerKey + ":" + secret), "Content-Type": "application/json" };

  try {
    if (body.action === "confirm") {
      const { orderId, paymentId, signature } = body;
      if (typeof orderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(orderId)
          || typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
        return json({ error: "Invalid payment reference" }, 400);
      }
      const { data: funding, error } = await server.from("campaign_funding_orders")
        .select("provider_order_id, amount_paise").eq("provider_order_id", orderId).eq("payer_id", user.id).maybeSingle();
      if (error || !funding) return json({ error: "Funding order unavailable" }, 404);
      if (!await validSignature(funding.provider_order_id + "|" + paymentId, signature, secret)) {
        return json({ error: "Invalid payment signature" }, 400);
      }
      const response = await fetch("https://api.razorpay.com/v1/payments/" + paymentId, {
        headers, signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return json({ error: "Payment verification is pending" }, 502);
      const payment = await response.json();
      if (!isCapturedPayment(payment) || payment.id !== paymentId
        || payment.order_id !== funding.provider_order_id || payment.amount !== Number(funding.amount_paise)) {
        return json({ status: "pending" });
      }
      const { error: recordError } = await server.rpc("record_captured_campaign_funding", {
        order_reference: payment.order_id, payment_reference: payment.id, captured_paise: payment.amount,
      });
      if (recordError) throw recordError;
      return json({ status: "funded" });
    }

    const ids = body.applicationIds ?? (body.contractId ? [body.contractId] : []);
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100
      || ids.some(id => typeof id !== "string" || !uuid.test(id))) {
      return json({ error: "Select between 1 and 100 approved applications" }, 400);
    }
    const { data: funding, error } = await server.rpc("prepare_campaign_funding", {
      actor: user.id, application_ids: ids,
    }).single();
    if (error || !funding) return json({ error: error?.message ?? "Funding order unavailable" }, 400);

    if (funding.provider_order_id) {
      return json({ id: funding.provider_order_id, amount: Number(funding.amount_paise), currency: "INR" });
    }
    if (funding.reused) {
      return json({ error: "An order is being prepared. If it does not appear, contact Dotfluence before trying to pay." }, 409);
    }

    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST", headers, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ amount: Number(funding.amount_paise), currency: "INR", receipt: funding.funding_id }),
    });
    if (!response.ok) throw new Error("Provider rejected the order");
    const order = await response.json();
    if (typeof order.id !== "string" || !/^order_[A-Za-z0-9]+$/.test(order.id)
      || order.amount !== Number(funding.amount_paise) || order.currency !== "INR") {
      throw new Error("Provider order did not match the reservation");
    }
    const { error: saveError } = await server.from("campaign_funding_orders")
      .update({ provider_order_id: order.id }).eq("id", funding.funding_id).is("provider_order_id", null).select("id").single();
    if (saveError) throw saveError;
    return json({ id: order.id, amount: order.amount, currency: order.currency });
  } catch (error) {
    console.error("Campaign funding request failed:", error instanceof Error ? error.message : "Database operation did not complete");
    return json({ error: "The funding request couldn’t be confirmed. Check the campaign before retrying." }, 502);
  }
});
