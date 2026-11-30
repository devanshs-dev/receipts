import { json, getUser } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const configured = !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const u = configured ? await getUser(request, env) : null;
  return json({ configured, user: u ? { email: u.email, name: u.name } : null });
}
