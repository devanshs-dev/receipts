import { json, getUser, sameOrigin } from "../../../lib/auth.js";
import { decrypt } from "../../../lib/crypto.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env);
  if (!u) return json({ error: "signin" }, 401);
  const row = await env.DB.prepare("SELECT refresh_token FROM gmail WHERE user_id = ?").bind(u.id).first();
  if (row) {
    try { await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(await decrypt(env, row.refresh_token)), { method: "POST" }); } catch {}
    await env.DB.prepare("DELETE FROM gmail WHERE user_id = ?").bind(u.id).run();
  }
  return json({ ok: true });
}
