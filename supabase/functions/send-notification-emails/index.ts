import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const appUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

Deno.serve(async request => {
  if (request.method !== "POST") return new Response(null, { status: 405 });

  const token = request.headers.get("x-notification-worker");
  if (!token || !appUrl || !serviceKey || request.headers.get("authorization") !== "Bearer " + serviceKey) {
    return new Response(null, { status: 401 });
  }

  const database = createClient(appUrl, serviceKey, { auth: { persistSession: false } });
  const authorized = await database.rpc("valid_notification_worker", { worker_token: token });
  if (authorized.error || authorized.data !== true) return new Response(null, { status: 403 });

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("NOTIFICATION_EMAIL_FROM") || "Dotfluence <notifications@dotfluence.in>";
  if (!resendKey) return Response.json({ status: "missing_resend_key" }, { status: 503 });

  const { data: messages, error } = await database.rpc("claim_notification_emails");
  if (error) return Response.json({ status: "queue_unavailable" }, { status: 503 });

  for (const message of messages ?? []) {
    const now = new Date().toISOString();
    let result: Record<string, string>;
    if (!message.email) {
      result = { failed_at: now };
    } else {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + resendKey,
            "Content-Type": "application/json",
            "Idempotency-Key": "dotfluence-notification/" + message.notification_id,
          },
          body: JSON.stringify({
            from,
            to: [message.email],
            subject: "New Dotfluence activity",
            text: "You have a new notification. Sign in to Dotfluence to view it: https://platform.dotfluence.in",
          }),
          signal: AbortSignal.timeout(6_000),
        });
        result = response.ok ? { sent_at: now } :
          message.attempt >= 5 ? { failed_at: now } :
          { available_at: new Date(Date.now() + (2 ** message.attempt) * 60_000).toISOString() };
      } catch {
        result = message.attempt >= 5 ? { failed_at: now } :
          { available_at: new Date(Date.now() + (2 ** message.attempt) * 60_000).toISOString() };
      }
    }
    await database.from("notification_email_outbox").update(result)
      .eq("notification_id", message.notification_id).eq("attempts", message.attempt);
  }

  return Response.json({ status: "ok", processed: messages?.length ?? 0 });
});
