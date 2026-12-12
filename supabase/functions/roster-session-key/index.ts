// Issues the signed-in user's roster encryption key. The secret never leaves the server.
// Secret: ROSTER_SESSION_SECRET (at least 32 random characters).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { ...cors, "Cache-Control": "no-store" } });

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("ROSTER_SESSION_SECRET");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!secret || secret.length < 32 || !url || !anonKey) return reply({ error: "Roster sessions are unavailable" }, 503);

  const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply({ error: "Sign in to continue" }, 401);
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user) return reply({ error: "Sign in to continue" }, 401);

  const encoder = new TextEncoder();
  const hmac = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const raw = new Uint8Array(await crypto.subtle.sign("HMAC", hmac, encoder.encode("roster-session:" + user.id)));
  return reply({ key: btoa(String.fromCharCode(...raw)) });
});
