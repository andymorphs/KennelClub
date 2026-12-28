// Sends only codes issued by the database for the authenticated caller.
// Configure KENNELCLUB_RESEND_API_KEY and KENNELCLUB_FROM_EMAIL as Edge secrets.
const site = "https://andymorphs.github.io/KennelClub/";
const allowedOrigins = new Set([
  "https://andymorphs.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
  const reply = (status: number, error?: string) =>
    new Response(JSON.stringify(error ? { error } : { sent: true }), { status, headers });
  if (origin && !allowedOrigins.has(origin)) return reply(403, "Origin not allowed.");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, "Method not allowed.");

  const authorization = req.headers.get("authorization") || "";
  if (!/^Bearer [^\s]+$/i.test(authorization)) return reply(401, "Sign in required.");
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const resendKey = Deno.env.get("KENNELCLUB_RESEND_API_KEY");
  const from = Deno.env.get("KENNELCLUB_FROM_EMAIL");
  if (!url || !anon || !resendKey || !from) return reply(503, "Email delivery is not configured yet. You can still generate and copy a code.");

  let body: { id?: unknown; email?: unknown };
  try {
    const text = await req.text();
    if (text.length > 1024) return reply(400, "Request too large.");
    body = JSON.parse(text);
  } catch { return reply(400, "Invalid request."); }
  const id = body?.id;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply(400, "Enter a valid dog and email address.");
  }
  const authHeaders = { authorization, apikey: anon, "Content-Type": "application/json" };
  try {
    const user = await fetch(`${url}/auth/v1/user`, { headers: authHeaders });
    if (!user.ok) return reply(401, "Sign in required.");
    const issued = await fetch(`${url}/rest/v1/rpc/kc_create_emailed_owner_code`, {
      method: "POST", headers: authHeaders, body: JSON.stringify({ p_dog: id, p_email: email }),
    });
    if (!issued.ok) {
      const detail = await issued.json().catch(() => ({}));
      if (typeof detail.message === "string" && detail.message.includes("Email limit reached")) {
        return reply(429, "Email limit reached. Try again in 15 minutes.");
      }
      return reply(403, "Unable to issue a code for this dog and email.");
    }
    const code = await issued.json();
    if (typeof code !== "string" || !/^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/.test(code)) {
      return reply(500, "Unable to issue the code.");
    }
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${resendKey}`, "Content-Type": "application/json", "Idempotency-Key": `kennelclub-${code}` },
      body: JSON.stringify({
        from, to: [email], subject: "Your KennelClub dog access code",
        text: `Your KennelClub sharing code is ${code}.\n\nSign in at ${site} with this email address, then select Enter sharing code. The code expires in 7 days and can be used once.\n\nIf you weren't expecting this email, you can ignore it.`,
      }),
    });
    if (!sent.ok) return reply(502, "Email could not be sent. Check the Resend sender settings or generate a code to copy.");
    return reply(200);
  } catch {
    return reply(502, "Email delivery could not be confirmed. Check delivery before retrying.");
  }
});
