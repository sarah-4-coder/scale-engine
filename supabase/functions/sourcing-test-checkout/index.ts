import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: object, status = 200) => Response.json(body, { status, headers: cors });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const linkId = /^plink_[A-Za-z0-9]+$/;
type PaymentLink = {
  reference_id: string; amount: number; amount_paid: number; currency: string;
  id: string; status: string; short_url: string;
  payments?: { payment_id: string; amount: number; status: string }[];
};

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const testKey = Deno.env.get("RAZORPAY_TEST_KEY_ID");
  const key = testKey ?? Deno.env.get("RAZORPAY_KEY_ID");
  const secret = Deno.env.get(testKey ? "RAZORPAY_TEST_KEY_SECRET" : "RAZORPAY_KEY_SECRET");
  if (!url || !serviceKey || !key?.startsWith("rzp_test_") || !secret) {
    return reply({ error: "Razorpay Test Mode isn’t configured" }, 503);
  }
  const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply({ error: "Sign in to continue" }, 401);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const server = createClient(url, serviceKey, options);
  const { data: { user }, error: authError } = await server.auth.getUser(token);
  if (authError || !user) return reply({ error: "Sign in to continue" }, 401);
  const input = await request.json().catch(() => null);
  if (!input || !uuid.test(input.target) || !["start", "status"].includes(input.action)
    || (input.kind != null && !["sourcing", "discovery"].includes(input.kind))) {
    return reply({ error: "Invalid checkout request" }, 400);
  }
  const isDiscovery = input.kind === "discovery";

  async function provider(path: string, data?: object) {
    const response = await fetch("https://api.razorpay.com/v1/payment_links" + path, {
      method: data ? "POST" : "GET",
      headers: { Authorization: "Basic " + btoa(key + ":" + secret), "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("Razorpay test checkout request failed");
    return response.json();
  }

  try {
    const caller = createClient(url, serviceKey, { ...options, global: { headers: { Authorization: "Bearer " + token } } });
    const { data: order, error } = await caller.rpc(isDiscovery ? "reserve_discovery_subscription_test_checkout" : "reserve_sourcing_test_checkout", {
      target: input.target, start_checkout: input.action === "start",
    });
    if (error || !order) return reply({ error: "Couldn’t access this checkout" }, 403);
    if (order.status === "paid_test" || order.status === "delivered") return reply({ status: "paid_test" });
    if (order.status !== "quoted") return reply({ error: "This request isn’t ready for payment" }, 409);
    if (!order.reference) return reply({ status: "ready" });
    const reference = (isDiscovery ? "dsc_" : "src_") + order.reference.replace(/-/g, "");
    async function find(): Promise<PaymentLink | undefined> {
      const result = await provider("?reference_id=" + encodeURIComponent(reference));
      return result.payment_links?.find((link: PaymentLink) => link.reference_id === reference);
    }
    let link = await find();
    if (!link && input.action === "start") {
      try {
        link = await provider("", {
          reference_id: reference, amount: order.amount, currency: "INR", accept_partial: false,
          description: isDiscovery ? "Dotfluence Discovery monthly access — test payment" : "Dotfluence creator sourcing — test payment",
          expire_by: Math.floor(Date.now() / 1000) + 3600,
          notify: { sms: false, email: false },
        });
      } catch {
        link = await find();
        if (!link) throw new Error("Razorpay test link could not be created");
      }
    }
    if (!link) return reply({ status: "ready" });
    if (link.status === "paid" && linkId.test(link.id)) link = await provider("/" + link.id);
    if (!link || !linkId.test(link.id) || link.reference_id !== reference || link.amount !== order.amount || link.currency !== "INR") {
      throw new Error("Payment link does not match this sourcing quote");
    }
    if (["paid", "expired", "cancelled"].includes(link.status)) {
      const captured = link.payments?.find(payment => payment.status === "captured" && payment.amount === link!.amount);
      if (link.status === "paid" && (link.amount_paid !== link.amount || !captured)) {
        throw new Error("Captured payment details are unavailable");
      }
      const { data: paid, error: reconcileError } = await server.rpc(isDiscovery ? "reconcile_discovery_subscription_test_checkout" : "reconcile_sourcing_test_checkout", {
        target: input.target, reference: order.reference, amount: link.amount,
        provider_status: link.status, payment: captured?.payment_id,
      });
      if (reconcileError || (link.status === "paid" && !paid)) throw new Error("Payment is awaiting reconciliation");
      return reply({ status: paid ? "paid_test" : "closed" });
    }
    const checkout = new URL(link.short_url);
    if (checkout.protocol !== "https:" || !["rzp.io", "razorpay.com"].includes(checkout.hostname)) {
      throw new Error("Unexpected checkout URL");
    }
    return reply({ status: "pending", url: checkout.href });
  } catch (error) {
    console.error("Sourcing test checkout failed", error instanceof Error ? error.message : "Database error");
    return reply({ error: "Couldn’t verify test checkout. Check payment status before trying again." }, 502);
  }
});
