// DELETE-by-POST: wipes everything we hold for the signed-in user (and revokes the Gmail grant).
import { json, getUser, sameOrigin, setCookie } from "../../lib/auth.js";
import { decrypt } from "../../lib/crypto.js";
const TABLES = ["receipts", "profiles", "resumes", "ai_tokens", "gmail", "gmail_seen", "sessions", "push_subs", "notifs", "bg", "boards", "cheers", "ai_usage", "user_keys", "capture_keys"];
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  let b = {}; try { b = await request.json(); } catch {}
  if (b.confirm !== "DELETE") return json({ error: "confirm" }, 400);
  try { const g = await env.DB.prepare("SELECT refresh_token FROM gmail WHERE user_id = ?").bind(u.id).first(); if (g) await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(await decrypt(env, g.refresh_token)), { method: "POST" }); } catch {}
  for (const t of TABLES) { try { await env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(u.id).run(); } catch {} }
  try { await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(u.id).run(); } catch {}
  return json({ ok: true }, 200, { "set-cookie": setCookie("rc_sess", "", 0) });
}
