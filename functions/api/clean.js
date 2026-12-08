import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { consolidate } from "../../lib/consolidate.js";
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env);
  if (!u) return json({ error: "signin" }, 401);
  return json(await consolidate(env, u.id));
}
