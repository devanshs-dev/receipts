import { json, getUser, sameOrigin } from "../../../lib/auth.js";
import { syncBox } from "../../../lib/gmailsync.js";
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env);
  if (!u) return json({ error: "signin" }, 401);
  let body = {}; try { body = await request.json(); } catch {}
  const [st, out] = await syncBox(env, u, body);
  return json(out, st);
}
