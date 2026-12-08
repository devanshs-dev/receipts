import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { consolidate, needsGhost } from "../../lib/consolidate.js";

async function list(env, uid) {
  const { results } = await env.DB.prepare("SELECT data FROM receipts WHERE user_id = ? AND deleted = 0").bind(uid).all();
  return results.map(r => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
}

export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env);
  if (!u) return json({ error: "signin" }, 401);
  let items = await list(env, u.id);
  if (items.some(needsGhost)) { try { await consolidate(env, u.id); items = await list(env, u.id); } catch {} }
  return json({ items });
}

// body: { items: [ {id, updated, ...receipt} or {id, updated, deleted:true} ] }
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env);
  if (!u) return json({ error: "signin" }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const incoming = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
  const stmts = [];
  for (const it of incoming) {
    if (!it || typeof it.id !== "string" || it.id.length > 64) continue;
    const updated = Number(it.updated) || Date.now();
    const data = JSON.stringify(it);
    if (data.length > 60000) continue;
    stmts.push(env.DB.prepare(
      "INSERT INTO receipts (user_id,id,data,updated,deleted) VALUES (?,?,?,?,?) " +
      "ON CONFLICT(user_id,id) DO UPDATE SET data=excluded.data, updated=excluded.updated, deleted=excluded.deleted WHERE excluded.updated >= receipts.updated"
    ).bind(u.id, it.id, data, updated, it.deleted ? 1 : 0));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ items: await list(env, u.id) });
}
