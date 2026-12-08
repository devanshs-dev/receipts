import { rand, setCookie, getUser } from "../../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.GOOGLE_CLIENT_ID || !env.DB) return new Response("not set up", { status: 503 });
  const u = await getUser(request, env);
  if (!u) return new Response(null, { status: 302, headers: { location: "/api/auth/login" } });
  const url = new URL(request.url);
  const state = "g-" + rand(16);
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: url.origin + "/api/auth/callback",
    response_type: "code",
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    access_type: "offline",
    prompt: "consent",
    login_hint: u.email || "",
    state,
  });
  return new Response(null, {
    status: 302,
    headers: { location: "https://accounts.google.com/o/oauth2/v2/auth?" + q, "set-cookie": setCookie("rc_state", state, 600) },
  });
}
