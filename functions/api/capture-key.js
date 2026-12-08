import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { captureToken } from "../../lib/capture.js";
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  return json({ token: await captureToken(env, u.id), base: new URL(request.url).origin });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  return json({ token: await captureToken(env, u.id, true), base: new URL(request.url).origin });
}
