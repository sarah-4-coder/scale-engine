import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isCapturedPayment, validSignature } from "../_shared/razorpayFunding.ts";

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (Deno.env.get("ENABLE_RAZORPAY") !== "true" || !Deno.env.get("RAZORPAY_KEY_ID")?.startsWith("rzp_live_") || !secret || !serviceKey) {
    return new Response("Online payments are unavailable", { status: 503 });
  }

  const raw = await req.text();
  if (!await validSignature(raw, req.headers.get("x-razorpay-signature"), secret)) {
    return new Response("Invalid signature", { status: 401 });
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Invalid event", { status: 400 });
  }
  if (!["payment.captured", "order.paid"].includes(event?.event)) return new Response("Ignored");
  const payment = event.payload?.payment?.entity;
  if (!isCapturedPayment(payment)) return new Response("Invalid captured payment", { status: 400 });

  const server = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
  const { data: funding, error } = await server.from("campaign_funding_orders")
    .select("id").eq("provider_order_id", payment.order_id).maybeSingle();
  if (error) return new Response("Retry later", { status: 503 });
  if (!funding) return new Response("Ignored");
  const { error: recordError } = await server.rpc("record_captured_campaign_funding", {
    order_reference: payment.order_id, payment_reference: payment.id, captured_paise: payment.amount,
  });
  if (recordError) return new Response("Could not record funding", { status: 503 });
  return new Response("Recorded");
});
