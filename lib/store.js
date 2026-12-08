// shared data helpers: receipts, profile, resumes, connector tokens
import { finalize } from "./consolidate.js";
let ready = false;
export async function ensure(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS profiles (user_id TEXT PRIMARY KEY, data TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS resumes (user_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT, tag TEXT, filename TEXT, mime TEXT, size INTEGER, data TEXT, link TEXT, text TEXT, share TEXT, is_default INTEGER DEFAULT 0, created INTEGER, PRIMARY KEY (user_id, id))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, label TEXT, created INTEGER, last_used INTEGER)"),
  ]);
  ready = true;
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => new Date(Date.now() + 198e5).toISOString().slice(0, 10);

export async function listItems(env, userId) {
  const { results } = await env.DB.prepare("SELECT data FROM receipts WHERE user_id = ? AND deleted = 0").bind(userId).all();
  return results.map(r => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
}
export async function saveItem(env, userId, rec) {
  rec.updated = Date.now();
  finalize(rec);
  await env.DB.prepare("INSERT INTO receipts (user_id,id,data,updated,deleted) VALUES (?,?,?,?,0) ON CONFLICT(user_id,id) DO UPDATE SET data=excluded.data, updated=excluded.updated, deleted=0")
    .bind(userId, rec.id, JSON.stringify(rec), rec.updated).run();
  return rec;
}
export async function getProfile(env, userId) {
  await ensure(env);
  const r = await env.DB.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(userId).first();
  try { return r ? JSON.parse(r.data) : {}; } catch { return {}; }
}
export async function setProfile(env, userId, p) {
  await ensure(env);
  const clean = {};
  for (const k of ["name", "headline", "targets", "about", "links", "tone", "resumeText"]) clean[k] = String(p[k] || "").slice(0, k === "resumeText" ? 8000 : 1200);
  await env.DB.prepare("INSERT INTO profiles (user_id,data) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data").bind(userId, JSON.stringify(clean)).run();
  return clean;
}
export async function listResumes(env, userId, origin) {
  await ensure(env);
  const { results } = await env.DB.prepare("SELECT id,name,tag,filename,mime,size,link,share,is_default,created, length(text) AS tl FROM resumes WHERE user_id = ? ORDER BY is_default DESC, created DESC").bind(userId).all();
  return results.map(r => ({ id: r.id, name: r.name, tag: r.tag, filename: r.filename, size: r.size, hasFile: !!r.filename, link: r.link || "", shareUrl: r.share && r.filename ? origin + "/r/" + r.share : (r.link || ""), isDefault: !!r.is_default, hasText: !!r.tl, created: r.created }));
}

// ---- match an application by id or by company (+ optional role)
export function findApp(items, a = {}) {
  if (a.id) { const x = items.find(i => i.id === a.id); if (x) return x; }
  const c = String(a.company || "").toLowerCase().trim(); if (!c) return null;
  const r = String(a.role || "").toLowerCase().trim();
  const hits = items.filter(i => i.company.toLowerCase().includes(c) || c.includes(i.company.toLowerCase()));
  if (!hits.length) return null;
  return (r && hits.find(i => i.role.toLowerCase().includes(r) || r.includes(i.role.toLowerCase()))) || hits.sort((x, y) => (y.updated || 0) - (x.updated || 0))[0];
}
export const brief = i => {
  const ev = (i.events || []).filter(e => e.type === "email" || e.type === "wrote").sort((a, b) => a.t - b.t).pop();
  const due = (i.events || []).filter(e => e.due).map(e => e.due).sort().pop();
  return { id: i.id, company: i.company, role: i.role, platform: i.platform, status: i.status, applied: i.applied, follow: i.follow || "", resume: i.resumeName || "", last: ev ? ev.title + " (" + new Date(ev.t).toISOString().slice(0, 10) + ")" : "", due: due || "", contact: i.replyTo || i.contact || "" };
};
export { today };
