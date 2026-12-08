// every AI call goes through ai(): per-user daily credits, a shared "ana is resting" breaker,
// a fallback model, and bring-your-own-key so heavy users never block everyone else.
import { configured, callModel } from "./ai.js";
import { encrypt, decrypt } from "./crypto.js";

export class AIError extends Error { constructor(code, extra = {}) { super(code); this.code = code; Object.assign(this, extra); } }
let ready = false;
async function ensure(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER DEFAULT 0, PRIMARY KEY (user_id, day))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_state (k TEXT PRIMARY KEY, v TEXT)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS user_keys (user_id TEXT PRIMARY KEY, gem TEXT)"),
  ]);
  ready = true;
}
const today = () => new Date(Date.now() + 198e5).toISOString().slice(0, 10);
export const capFor = (env, uid) => (String(uid).startsWith("ip:") ? 8 : Number(env.AI_DAILY_CAP) || 40);

export async function ownKey(env, uid) {
  await ensure(env);
  const r = await env.DB.prepare("SELECT gem FROM user_keys WHERE user_id = ?").bind(uid).first();
  if (!r || !r.gem) return "";
  try { return await decrypt(env, r.gem); } catch { return ""; }
}
export async function setOwnKey(env, uid, key) {
  await ensure(env);
  if (!key) { await env.DB.prepare("DELETE FROM user_keys WHERE user_id = ?").bind(uid).run(); return; }
  await env.DB.prepare("INSERT INTO user_keys (user_id,gem) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET gem = excluded.gem").bind(uid, await encrypt(env, key)).run();
}
async function coolUntil(env) { const r = await env.DB.prepare("SELECT v FROM ai_state WHERE k = 'cool'").first(); return r ? Number(r.v) || 0 : 0; }
async function setCool(env, ms) { await env.DB.prepare("INSERT INTO ai_state (k,v) VALUES ('cool',?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(Date.now() + ms)).run(); }

export async function usage(env, uid) {
  await ensure(env);
  const [u, own, cool] = await Promise.all([
    env.DB.prepare("SELECT n FROM ai_usage WHERE user_id = ? AND day = ?").bind(uid, today()).first(),
    ownKey(env, uid), coolUntil(env),
  ]);
  return { used: u ? u.n : 0, cap: capFor(env, uid), own: !!own, resting: cool > Date.now(), shared: configured(env).ok };
}

// opts: { files, max, bg } bg = background work (gmail sync): no credit charged, still respects the breaker
export async function ai(env, uid, prompt, opts = {}) {
  await ensure(env);
  const own = await ownKey(env, uid), c = configured(env);
  if (!own && !c.ok) throw new AIError("ai_not_configured");
  if (!own) {
    const cool = await coolUntil(env);
    if (cool > Date.now()) throw new AIError("ana_resting", { retry: Math.ceil((cool - Date.now()) / 1000) });
    if (!opts.bg) {
      const r = await env.DB.prepare("INSERT INTO ai_usage (user_id,day,n) VALUES (?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET n = n + 1 RETURNING n").bind(uid, today()).first();
      if (r.n > capFor(env, uid)) { await env.DB.prepare("UPDATE ai_usage SET n = n - 1 WHERE user_id = ? AND day = ?").bind(uid, today()).run(); throw new AIError("daily_limit"); }
    }
  }
  const tries = own
    ? [["gemini", own, { ...env, AI_MODEL: env.AI_OWN_MODEL || env.AI_MODEL || "gemini-2.5-flash" }]]
    : [[c.p, c.key, env], ...(env.AI_MODEL_FALLBACK ? [[c.p, c.key, { ...env, AI_MODEL: env.AI_MODEL_FALLBACK }]] : [])];
  let last;
  for (const [p, key, e2] of tries) {
    try { return await callModel(p, key, e2, prompt, opts); }
    catch (e) {
      last = e;
      if (own && [400, 401, 403].includes(e.status)) throw new AIError("own_key_bad");
      if (!own && e.status === 429) await setCool(env, /per ?day|daily/i.test(e.body || "") ? 30 * 60000 : 75000);
    }
  }
  if (!own && last && last.status === 429) { const cool = await coolUntil(env); throw new AIError("ana_resting", { retry: Math.max(30, Math.ceil((cool - Date.now()) / 1000)) }); }
  throw new AIError("ai_failed", { detail: String(last && last.message || "").slice(0, 60) });
}

const HTTP = { daily_limit: 429, ana_resting: 429, ai_not_configured: 503, own_key_bad: 400, ai_failed: 502 };
const SAY = {
  daily_limit: "you've used today's ana credits. add your own free Gemini key in 👤 you → data for way more, or come back tomorrow.",
  ana_resting: "ana is catching her breath because a lot of people are using her. try again in a minute.",
  ai_not_configured: "ana isn't set up on this site yet.", own_key_bad: "your Gemini key was rejected. check it in 👤 you → data.", ai_failed: "ana is a bit busy rn, try again in a sec.",
};
export function aiFail(e, json) {
  const code = e instanceof AIError ? e.code : "ai_failed";
  return json({ error: code, retry: e && e.retry, reply: SAY[code] || SAY.ai_failed }, HTTP[code] || 502);
}
