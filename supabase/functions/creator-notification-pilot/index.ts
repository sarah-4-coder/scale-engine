import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (value: object, status = 200) => Response.json(value, { status, headers: cors });
async function keys() {
  const table = db.from("creator_push_keys");
  const row = await table.select("public_key,private_key").eq("id", true).maybeSingle().throwOnError();
  if (row.data) return row.data;
  const pair = webpush.generateVAPIDKeys();
  const insert = await table.insert({ id: true, public_key: pair.publicKey, private_key: pair.privateKey });
  if (insert.error && insert.error.code !== "23505") throw insert.error;
  return (await table.select("public_key,private_key").eq("id", true).single().throwOnError()).data!;
}
function supportedEndpoint(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.port && !u.username && !u.password &&
      (["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(u.hostname)
       || u.hostname.endsWith(".push.apple.com") || u.hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}
async function deliver(job: Record<string, any>) {
  const text = job.title + "\n" + job.message;
  if (job.channel === "push") {
    if (!job.subscription || !supportedEndpoint(job.subscription.endpoint)) return "failed";
    const pair = await keys();
    try {
      const delivery = await db.from("creator_notice_delivery").select("notifications(role,type,metadata)").eq("id",job.job_id).single().throwOnError();
      const notice = delivery.data?.notifications;
      const campaign = notice?.metadata?.campaign_id;
      const section = notice?.metadata?.creator_section;
      const creator = notice?.role==="influencer";
      const page = creator && typeof campaign==="string"
        ? (["offer","content","payout","delivery"].includes(section)
          ? "/dashboard/campaigns/my/"+encodeURIComponent(campaign)+"#"+section
          : "/dashboard/campaigns/all?campaign="+encodeURIComponent(campaign))
        : creator ? "/dashboard" : "/company/login";
      await webpush.sendNotification(job.subscription, JSON.stringify({ tag: "notice-" + job.job_id, page, title: job.title }), {
        TTL: 3600, timeout: 6500, vapidDetails: {subject:"mailto:notifications@dotfluence.in",publicKey:pair.public_key,privateKey:pair.private_key}
      });
      return "sent";
    } catch (e) {
      if ([404,410].includes(e.statusCode)) {
        await db.from("creator_push_devices").delete().eq("id",job.device_id);
        return "failed";
      }
      throw e;
    }
  }
  if (job.channel === "email") {
    if (!job.email) return "failed";
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) throw new Error("Email configuration required");
    const r = await fetch("https://api.resend.com/emails",{method:"POST",
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"creator-pilot/"+job.job_id},
      body:JSON.stringify({from:Deno.env.get("NOTIFICATION_EMAIL_FROM") || "Dotfluence <notifications@dotfluence.in>",to:[job.email],subject:job.title,text}),
      signal:AbortSignal.timeout(6500)});
    if (!r.ok) throw new Error("Email rejected");
    return "sent";
  }
  if (!job.sms) return "failed";
  const sid=Deno.env.get("TWILIO_ACCOUNT_SID"), token=Deno.env.get("TWILIO_AUTH_TOKEN"), from=Deno.env.get("TWILIO_FROM_NUMBER");
  if (!sid || !token || !from) {
    console.warn("Creator SMS pilot requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER");
    throw new Error("SMS configuration required");
  }
  const r=await fetch("https://api.twilio.com/2010-04-01/Accounts/"+encodeURIComponent(sid)+"/Messages.json",{
    method:"POST",headers:{Authorization:"Basic "+btoa(sid+":"+token)},
    body:new URLSearchParams({To:job.sms,From:from,Body:("Dotfluence: "+text).slice(0,1000)}),signal:AbortSignal.timeout(6500)
  }).catch(()=>null);
  if (r?.status===429) throw new Error("SMS rate limit");
  return r?.ok ? "sent" : "failed";
}
Deno.serve(async req=>{
  if(req.method==="OPTIONS") return new Response(null,{headers:cors});
  if(req.method!=="POST") return json({},405);
  try {
    const token=req.headers.get("x-notification-worker");
    if(token){
      const valid=await db.rpc("valid_notification_worker",{worker_token:token});
      if(valid.data!==true) return json({},403);
      const {data}=await db.rpc("claim_creator_pilot_delivery").throwOnError();
      await Promise.all((data??[]).map(async job=>{
        let status;
        try {status=await deliver(job);} catch {status=job.attempt>=5?"failed":"pending";}
        await db.from("creator_notice_delivery").update({status,due_at:new Date(Date.now()+2**Math.min(job.attempt,8)*60000).toISOString()})
          .eq("id",job.job_id).eq("attempts",job.attempt).throwOnError();
      }));
      return json({ processed: data?.length ?? 0, smsConfigured: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"].every(key => !!Deno.env.get(key)) });
    }
    const jwt=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if(!jwt) return json({},401);
    const {data:{user}}=await db.auth.getUser(jwt);
    if(!user) return json({},401);
    const tester=await db.from("creator_notification_testers").select("user_id").eq("user_id",user.id).maybeSingle().throwOnError();
    if(!tester.data) return json({enabled:false});
    const payload=await req.json();
    if(payload.action==="status") return json({enabled:true,publicKey:(await keys()).public_key});
    const sub=payload.subscription;
    if(!supportedEndpoint(sub?.endpoint)) return json({},400);
    if(payload.action==="remove"){
      await db.from("creator_push_devices").delete().eq("user_id",user.id).eq("endpoint",sub.endpoint).throwOnError();
    } else if(payload.action==="subscribe" && /^[\w-]{87}$/.test(sub.keys?.p256dh??"") && /^[\w-]{22}$/.test(sub.keys?.auth??"")){
      const device = await db.from("creator_push_devices").upsert({user_id:user.id,endpoint:sub.endpoint,subscription:{endpoint:sub.endpoint,keys:{p256dh:sub.keys.p256dh,auth:sub.keys.auth}}},{onConflict:"endpoint"}).select("id").single().throwOnError();
      const sample = await db.from("notifications").select("id").eq("user_id",user.id).eq("type","creator_delivery_test").order("created_at",{ascending:false}).limit(1).maybeSingle().throwOnError();
      if (sample.data) {
        await db.from("creator_notice_delivery").upsert({user_id:user.id,notification_id:sample.data.id,channel:"push",device_id:device.data.id},{onConflict:"notification_id,channel,device_id",ignoreDuplicates:true}).throwOnError();
      }
    } else return json({},400);
    return json({enabled:true});
  } catch {return json({error:"Notification service unavailable"},503);}
});
