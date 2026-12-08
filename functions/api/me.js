import { json, getUser } from "../../lib/auth.js";
import { usage } from "../../lib/limits.js";

export async function onRequestGet({ request, env }) {
  const configured = !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const u = configured ? await getUser(request, env) : null;
  let gmail = false;
  if (u) { try { gmail = !!(await env.DB.prepare("SELECT 1 AS x FROM gmail WHERE user_id = ?").bind(u.id).first()); } catch {} }
  let ai = null;
  if (u) { try { ai = await usage(env, u.id); } catch {} }
  return json({ configured, gmail, ai, user: u ? { email: u.email, name: u.name } : null });
}
