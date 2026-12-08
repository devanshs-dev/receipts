// personal connector links for Claude / ChatGPT. Only the hash is stored.
import { json, getUser, sameOrigin, rand, sha256 } from "../../lib/auth.js";
import { ensure } from "../../lib/store.js";
const list = async (env, uid) => (await env.DB.prepare("SELECT id, label, created, last_used FROM ai_tokens WHERE user_id = ? ORDER BY created DESC").bind(uid).all()).results.map(r => ({ id: r.id.slice(0, 8), label: r.label, created: r.created, lastUsed: r.last_used }));
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  await ensure(env); return json({ links: await list(env, u.id) });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  await ensure(env);
  let b = {}; try { b = await request.json(); } catch {}
  if (b.revoke) { await env.DB.prepare("DELETE FROM ai_tokens WHERE user_id = ? AND substr(id,1,8) = ?").bind(u.id, String(b.revoke).slice(0, 8)).run(); return json({ links: await list(env, u.id) }); }
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM ai_tokens WHERE user_id = ?").bind(u.id).all();
  if (results[0].n >= 6) return json({ error: "max 6 links. remove one first" }, 400);
  const token = rand(24);
  await env.DB.prepare("INSERT INTO ai_tokens (id,user_id,label,created) VALUES (?,?,?,?)").bind(await sha256(token), u.id, String(b.label || "my AI").slice(0, 40), Date.now()).run();
  return json({ url: new URL(request.url).origin + "/mcp/" + token, links: await list(env, u.id) });
}
