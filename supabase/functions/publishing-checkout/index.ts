import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validSignature } from "../_shared/razorpayFunding.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const respond = (body: object, status = 200) => Response.json(body, { status, headers });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const linkId = /^plink_[A-Za-z0-9]+$/;
const paymentId = /^pay_[A-Za-z0-9]+$/;

type PaymentLink = {
  id: string; reference_id: string; status: string; amount: number; amount_paid: number; currency: string;
  short_url: string; payments?: { payment_id: string; amount: number; status: string }[];
};

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const keyId = Deno.env.get("PUBLISHING_RAZORPAY_KEY_ID");
  const keySecret = Deno.env.get("PUBLISHING_RAZORPAY_KEY_SECRET");
  const webhookSecret = Deno.env.get("PUBLISHING_RAZORPAY_WEBHOOK_SECRET");
  const enabled = Deno.env.get("ENABLE_PUBLISHING_RAZORPAY") === "true";
  const ready = !!keyId?.startsWith("rzp_live_") && !!keySecret && !!webhookSecret && !!url && !!serviceKey;
  const specificTestKey = Deno.env.get("RAZORPAY_TEST_KEY_ID");
  const testKey = specificTestKey ?? Deno.env.get("RAZORPAY_KEY_ID");
  const testSecret = Deno.env.get(specificTestKey ? "RAZORPAY_TEST_KEY_SECRET" : "RAZORPAY_KEY_SECRET");
  const testReady = !enabled && !!testKey?.startsWith("rzp_test_") && !!testSecret;
  const signature = request.headers.get("x-razorpay-signature");
  const rawBody = await request.text();
  if (!url || !serviceKey || (!ready && !testReady)) {
    return signature ? respond({ error: "Checkout unavailable" }, 503) : respond({ mode: "manual" });
  }

  const server = createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  async function provider(path: string, body?: object, test = false) {
    const response = await fetch("https://api.razorpay.com/v1/payment_links" + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Basic " + btoa((test ? testKey : keyId) + ":" + (test ? testSecret : keySecret)),
        "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error("Razorpay request failed");
    return response.json();
  }
  function checkoutUrl(link: PaymentLink) {
    const parsed = new URL(link.short_url);
    if (parsed.protocol !== "https:" || !["rzp.io", "razorpay.com"].includes(parsed.hostname)) {
      throw new Error("Unexpected Razorpay checkout URL");
    }
    return parsed.href;
  }

  async function reconcile(link: PaymentLink, test = false) {
    const requestId = test ? link.reference_id.replace(/^test-/, "").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : link.reference_id;
    if (!uuid.test(requestId) || !linkId.test(link.id) || link.currency !== "INR"
      || !Number.isSafeInteger(link.amount) || link.amount <= 0) return false;
    const payment = link.payments?.find(entry => entry.status === "captured"
      && paymentId.test(entry.payment_id) && entry.amount === link.amount);
    if (link.status === "paid" && (link.amount_paid !== link.amount || !payment)) {
      throw new Error("Captured payment details unavailable");
    }
    if (!["paid", "expired", "cancelled"].includes(link.status)) return false;
    const { data, error } = await server.rpc(test ? "reconcile_test_publishing_checkout" : "reconcile_publishing_checkout", {
      request_id: requestId, provider_status: link.status, amount_paise: link.amount,
      payment_id: payment?.payment_id,
    });
    if (error) throw error;
    return data === true;
  }

  try {
    if (signature) {
      if (!ready) return respond({ error: "Live checkout unavailable" }, 503);
      if (!await validSignature(rawBody, signature, webhookSecret!)) return respond({ error: "Invalid signature" }, 401);
      const event = JSON.parse(rawBody);
      if (!["payment_link.paid", "payment_link.expired", "payment_link.cancelled"].includes(event.event)) {
        return respond({ received: true });
      }
      const entity = event.payload?.payment_link?.entity;
      if (linkId.test(entity?.id) && uuid.test(entity?.reference_id)) {
        await reconcile(await provider("/" + entity.id));
      }
      return respond({ received: true });
    }

    const input = JSON.parse(rawBody);
    if (input?.action === "availability") return respond({ mode: enabled && ready ? "online" : testReady ? "test" : "manual" });
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return respond({ error: "Sign in to continue" }, 401);
    const { data: { user }, error: authError } = await server.auth.getUser(token);
    if (authError || !user) return respond({ error: "Sign in to continue" }, 401);
    if (!input || !uuid.test(input.workspace) || !["start", "status"].includes(input.action)
      || (input.action === "start" && !["campaign", "monthly"].includes(input.plan))) {
      return respond({ error: "Invalid checkout request" }, 400);
    }
    const caller = createClient(url!, serviceKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const requestedOrigin = request.headers.get("origin") ?? "";
    const origin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(requestedOrigin)
      ? requestedOrigin : "https://platform.dotfluence.in";
    const {data: roles,error: roleError} = await server.from("user_roles").select("role").eq("user_id",user.id);
    if (roleError) throw roleError;
    const path = roles?.some(row => row.role==="agency") ? "/agency/pricing" : "/company/pricing";
    if (testReady) {
      const { data: order, error } = await caller.rpc("reserve_test_publishing_checkout", {
        workspace: input.workspace, requested_plan: input.action === "start" ? input.plan : null,
      });
      if (error) return respond({ error: "Workspace access required" },403);
      if (!order) return respond({ mode:"test", status:input.action==="start"?"unavailable":"none" });
      if (order.method==="manual") return respond({mode:"manual",status:"pending"});
      const reference = "test-" + order.id.replace(/-/g,"");
      const find = async () => (await provider("?reference_id="+encodeURIComponent(reference),undefined,true)).payment_links?.find((item:PaymentLink)=>item.reference_id===reference);
      let link: PaymentLink | undefined = await find();
      if (!link && input.action==="start") {
        try {
          link = await provider("", {
            reference_id:reference,amount:order.amount,currency:"INR",accept_partial:false,
            description:order.plan==="monthly"?"Dotfluence test monthly plan":"Dotfluence test campaign pass",
            expire_by:Math.floor(Date.now()/1000)+3600,
            callback_url:origin+path+"?checkout=test&workspace="+input.workspace,callback_method:"get",
            notify:{sms:false,email:false},
          },true);
        } catch { link=await find(); if(!link) throw new Error("Test checkout could not be created"); }
      }
      if (!link) return respond({mode:"test",status:"resume",plan:order.plan});
      if (link.status==="paid") link=await provider("/"+link.id,undefined,true);
      if (!link || link.reference_id!==reference || link.amount!==order.amount || link.currency!=="INR") throw new Error("Test checkout does not match reservation");
      if (await reconcile(link,true)) return respond({mode:"test",status:"activated"});
      if (["expired","cancelled"].includes(link.status)) return respond({mode:"test",status:"closed"});
      return respond({mode:"test",status:"pending",plan:order.plan,url:checkoutUrl(link)});
    }
    if (!ready || (input.action === "start" && !enabled)) {
      return input.action === "status" ? respond({ mode: "manual", status: "pending" })
        : respond({ error: "Online checkout is paused" }, 503);
    }
    const { data: order, error } = await caller.rpc("reserve_publishing_checkout", {
      workspace: input.workspace, requested_plan: input.action === "start" ? input.plan : null,
    });
    if (error) return respond({ error: "Couldn’t open checkout for this workspace" }, 403);
    if (!order) return respond({ mode: "online", status: "none" });
    if (order.method === "manual") return respond({ mode: "manual", status: "pending" });
    if (input.action === "start" && order.plan !== input.plan) {
      return respond({ mode: "online", status: "pending", plan: order.plan });
    }

    async function findLink(): Promise<PaymentLink | undefined> {
      const results = await provider("?reference_id=" + encodeURIComponent(order.id));
      return results.payment_links?.find((item: PaymentLink) => item.reference_id === order.id);
    }
    let link = await findLink();
    if (!link && input.action === "start") {
      try {
        link = await provider("", {
          reference_id: order.id, amount: order.amount, currency: "INR", accept_partial: false,
          description: order.plan === "monthly" ? "Dotfluence publishing access — one month" : "Dotfluence campaign pass",
          expire_by: Math.floor(Date.now() / 1000) + 86400,
          callback_url: origin + path + "?checkout=return&workspace=" + input.workspace,
          callback_method: "get", notify: { sms: false, email: false },
        });
      } catch {
        // The provider may have accepted a request whose response was lost.
        link = await findLink();
        if (!link) throw new Error("Publishing checkout could not be created");
      }
    }
    if (!link) return respond({ mode: "online", status: "resume", plan: order.plan });
    if (link.status === "paid" && linkId.test(link.id)) link = await provider("/" + link.id);
    if (link.reference_id !== order.id || link.amount !== order.amount || link.currency !== "INR") {
      throw new Error("Publishing checkout does not match its reservation");
    }
    if (await reconcile(link)) return respond({ mode: "online", status: "activated" });
    if (["expired", "cancelled"].includes(link.status)) return respond({ mode: "online", status: "closed" });
    return respond({ mode: "online", status: "pending", plan: order.plan, url: checkoutUrl(link) });
  } catch (error) {
    console.error("Publishing checkout failed", error instanceof Error ? error.message : "Database operation failed");
    return respond({ error: "Publishing checkout could not be verified. Check its status before paying again." }, 502);
  }
});
