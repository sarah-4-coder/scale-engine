import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (data: object, status = 200) => Response.json(data, { status, headers: cors });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  const appUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !appUrl || !serviceKey) return json({ error: "Sign in to continue" }, 401);
  const client = createClient(appUrl, serviceKey, { auth: { persistSession: false } });
  const { data: { user }, error: userError } = await client.auth.getUser(token);
  if (userError || !user) return json({ error: "Sign in to continue" }, 401);

  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const graphVersion = Deno.env.get("WHATSAPP_GRAPH_API_VERSION");
  const template = Deno.env.get("WHATSAPP_CAMPAIGN_TEMPLATE");
  const language = Deno.env.get("WHATSAPP_CAMPAIGN_TEMPLATE_LANGUAGE");
  if (!phoneId || !/^\d+$/.test(phoneId) || !accessToken || !graphVersion || !/^v\d+\.\d+$/.test(graphVersion)
    || !template || !language) return json({ error: "WhatsApp Business is awaiting configuration." }, 503);

  const body = await request.json().catch(() => null);
  if (typeof body?.campaignId !== "string" || !uuid.test(body.campaignId)
    || !Array.isArray(body.applicationIds) || body.applicationIds.length < 1 || body.applicationIds.length > 10
    || body.applicationIds.some(id => typeof id !== "string" || !uuid.test(id))) {
    return json({ error: "Select between 1 and 10 creators" }, 400);
  }

  const applicationIds = [...new Set(body.applicationIds)];
  const reservation = await client.rpc("reserve_campaign_whatsapp", {
    actor: user.id, target_campaign: body.campaignId, applications: applicationIds,
  });
  if (reservation.error) return json({ error: "Campaign is unavailable for WhatsApp outreach." }, 403);

  const recipients = reservation.data ?? [];
  const outcomes: string[] = [];
  for (let offset = 0; offset < recipients.length; offset += 3) {
    const results = await Promise.all(recipients.slice(offset, offset + 3).map(async recipient => {
      let status = "unknown";
      let messageId: string | null = null;
      try {
        const response = await fetch("https://graph.facebook.com/" + graphVersion + "/" + phoneId + "/messages", {
          method: "POST",
          headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: recipient.phone,
            type: "template",
            template: {
              name: template, language: { code: language },
              components: [{ type: "body", parameters: [
                { type: "text", text: recipient.campaign_name.replace(/\s+/g, " ").slice(0, 200) },
              ] }],
            },
          }),
          signal: AbortSignal.timeout(5_000),
        });
        const payload = await response.json().catch(() => null);
        if (response.ok && typeof payload?.messages?.[0]?.id === "string") {
          messageId = payload.messages[0].id;
          status = "accepted";
        } else if (response.status >= 400 && response.status < 500) status = "rejected";
      } catch {
        // The provider may have accepted a request before the connection was lost.
      }
      await client.from("campaign_whatsapp_outreach").update({ status, provider_message_id: messageId })
        .eq("id", recipient.outreach_id).eq("status", "reserved");
      return status;
    }));
    outcomes.push(...results);
  }
  return json({
    accepted: outcomes.filter(status => status === "accepted").length,
    rejected: outcomes.filter(status => status === "rejected").length,
    unknown: outcomes.filter(status => status === "unknown").length,
    skipped: applicationIds.length - recipients.length,
  });
});
