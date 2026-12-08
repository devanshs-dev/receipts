import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { getProfile, setProfile } from "../../lib/store.js";
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  const p = await getProfile(env, u.id); if (!p.name) p.name = u.name || "";
  return json(p);
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  let b = {}; try { b = await request.json(); } catch {}
  return json(await setProfile(env, u.id, b));
}
