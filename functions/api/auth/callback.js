import { cookies, rand, sha256, setCookie, getUser } from "../../../lib/auth.js";
import { encrypt } from "../../../lib/crypto.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = cookies(request).rc_state;
  if (url.searchParams.get("error")) return new Response(null, { status: 302, headers: { location: (state || "").startsWith("g-") ? "/?gmail=failed" : "/" } });
  if (!code || !state || !saved || state !== saved) return new Response("login failed (bad state)", { status: 400 });
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.DB) return new Response("login isn't set up yet", { status: 503 });

  const tr = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: url.origin + "/api/auth/callback",
      grant_type: "authorization_code",
    }),
  });
  if (!tr.ok) return new Response("login failed (token)", { status: 400 });
  const tj = await tr.json();
  const { access_token } = tj;
  if (state.startsWith("g-")) {
    // Gmail connect flow: user must already be signed in
    const me = await getUser(request, env);
    if (!me || !tj.refresh_token) return new Response(null, { status: 302, headers: { location: "/?gmail=failed" } });
    await env.DB.prepare("INSERT INTO gmail (user_id,refresh_token,connected) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET refresh_token=excluded.refresh_token, connected=excluded.connected")
      .bind(me.id, await encrypt(env, tj.refresh_token), Date.now()).run();
    const h2 = new Headers({ location: "/?gmail=connected" });
    h2.append("set-cookie", setCookie("rc_state", "", 0));
    return new Response(null, { status: 302, headers: h2 });
  }
  const ur = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: "Bearer " + access_token } });
  if (!ur.ok) return new Response("login failed (profile)", { status: 400 });
  const p = await ur.json();
  if (!p.sub) return new Response("login failed (profile)", { status: 400 });

  await env.DB.prepare(
    "INSERT INTO users (id,email,name,created) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email, name=excluded.name"
  ).bind(p.sub, p.email || "", p.name || "", Date.now()).run();

  const token = rand(32);
  const maxAge = 60 * 60 * 24 * 30;
  await env.DB.prepare("INSERT INTO sessions (id,user_id,expires) VALUES (?,?,?)")
    .bind(await sha256(token), p.sub, Date.now() + maxAge * 1000).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()).run();

  const h = new Headers({ location: "/" });
  h.append("set-cookie", setCookie("rc_sess", token, maxAge));
  h.append("set-cookie", setCookie("rc_state", "", 0));
  return new Response(null, { status: 302, headers: h });
}
