import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } });
const allowed = new Set(["https://andymorphs.github.io", "http://localhost:3000", "http://127.0.0.1:3000"]);
function validEndpoint(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.port && !u.username && !u.password &&
      /^(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
}
function equalSecret(a: string, b: string) {
  if (a.length !== b.length || !a.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function config() {
  let { data, error } = await admin.from("kc_push_config").select("*").eq("id", 1).single();
  if (error) throw error;
  if (!data.public_key) {
    const keys = webpush.generateVAPIDKeys();
    const result = await admin.from("kc_push_config")
      .update({ public_key: keys.publicKey, private_key: keys.privateKey }).eq("id", 1).is("public_key", null);
    if (result.error) throw result.error;
    ({ data, error } = await admin.from("kc_push_config").select("*").eq("id", 1).single());
    if (error) throw error;
  }
  return data;
}
Deno.serve(async req => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Content-Type": "application/json", "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": allowed.has(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info",
    "Access-Control-Allow-Methods": "POST,OPTIONS", "Vary": "Origin",
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !allowed.has(origin)) return reply({ error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const body = await req.json();
    if (body.action === "dispatch") {
      const { data: settings, error } = await admin.from("kc_push_config").select("dispatch_token").eq("id", 1).single();
      if (error || !equalSecret(req.headers.get("x-kc-dispatch-token") || "", settings.dispatch_token))
        return reply({ error: "Unauthorized" }, 401);
      const c = await config();
      const { data: jobs, error: claimError } = await admin.rpc("kc_claim_push_jobs");
      if (claimError) throw claimError;
      let sent = 0;
      await Promise.all((jobs || []).map(async (job: any) => {
        if (!validEndpoint(job.endpoint)) {
          await admin.from("kc_push_devices").delete().eq("endpoint", job.endpoint);
          return;
        }
        try {
          await webpush.sendNotification({
            endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth_key },
          }, JSON.stringify({ title: "KennelClub", body: "Your dog has a new care update." }),
          { TTL: 3600, timeout: 8000, urgency: "normal",
            vapidDetails: { subject: "https://andymorphs.github.io/KennelClub/", publicKey: c.public_key, privateKey: c.private_key } });
          sent++;
          await admin.from("kc_push_jobs").delete().eq("id", job.id);
        } catch (err: any) {
          if ([404, 410].includes(err?.statusCode))
            await admin.from("kc_push_devices").delete().eq("endpoint", job.endpoint);
          // Other failures remain leased for retry. The claim function expires them after five attempts.
        }
      }));
      return reply({ sent });
    }
    if (body.action !== "key") return reply({ error: "Unknown action" }, 400);
    const jwt = req.headers.get("authorization")?.replace(/^Bearer /i, "");
    if (!jwt) return reply({ error: "Sign in required" }, 401);
    const { data: { user }, error } = await admin.auth.getUser(jwt);
    if (error || !user) return reply({ error: "Sign in required" }, 401);
    const c = await config();
    return reply({ publicKey: c.public_key });
  } catch {
    return reply({ error: "Push service unavailable" }, 500);
  }
});
