import { json, getUser } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const configured = !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const u = configured ? await getUser(request, env) : null;
  let gmail = false;
  if (u) { try { gmail = !!(await env.DB.prepare("SELECT 1 AS x FROM gmail WHERE user_id = ?").bind(u.id).first()); } catch {} }
  return json({ configured, gmail, user: u ? { email: u.email, name: u.name } : null });
}
