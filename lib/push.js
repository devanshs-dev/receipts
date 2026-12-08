// Web Push without payload: we ping the device, the service worker then fetches
// the pending notifications itself (signed-in cookie). VAPID keys live in D1.
let ready = false;
export async function ensurePush(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS notifs (user_id TEXT NOT NULL, id TEXT NOT NULL, t INTEGER, title TEXT, body TEXT, url TEXT, shown INTEGER DEFAULT 0, PRIMARY KEY (user_id, id))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS bg (user_id TEXT PRIMARY KEY, last INTEGER DEFAULT 0, digest TEXT DEFAULT '', prefs TEXT DEFAULT '')"),
  ]);
  ready = true;
}
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));

export async function vapid(env) {
  await ensurePush(env);
  const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'vapid'").first();
  if (row) return JSON.parse(row.v);
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const v = { pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
  await env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(v)).run();
  return JSON.parse((await env.DB.prepare("SELECT v FROM kv WHERE k = 'vapid'").first()).v);
}
async function jwt(v, aud) {
  const key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const data = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://receipts-28k.pages.dev" });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(data));
  return data + "." + b64u(sig);
}
export async function pingUser(env, userId) {
  await ensurePush(env);
  const { results } = await env.DB.prepare("SELECT endpoint FROM push_subs WHERE user_id = ?").bind(userId).all();
  if (!results.length) return 0;
  const v = await vapid(env);
  let sent = 0;
  for (const { endpoint } of results.slice(0, 5)) {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { TTL: "86400", Urgency: "high", Authorization: `vapid t=${await jwt(v, new URL(endpoint).origin)}, k=${v.pub}`, "content-length": "0" } });
      if (r.status === 404 || r.status === 410) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(endpoint).run();
      else if (r.ok) sent++;
    } catch {}
  }
  return sent;
}
// list: [{id, title, body, url}] — ids make it fire only once
export async function notify(env, userId, list) {
  await ensurePush(env);
  if (!list.length) return 0;
  const now = Date.now();
  const res = await env.DB.batch(list.slice(0, 20).map(n => env.DB.prepare("INSERT OR IGNORE INTO notifs (user_id,id,t,title,body,url,shown) VALUES (?,?,?,?,?,?,0)").bind(userId, String(n.id).slice(0, 120), now, String(n.title).slice(0, 120), String(n.body || "").slice(0, 300), String(n.url || "/").slice(0, 300))));
  const fresh = res.reduce((k, r) => k + (r.meta?.changes || 0), 0);
  if (fresh) await pingUser(env, userId);
  return fresh;
}
export const DEFAULT_PREFS = { replies: true, deadlines: true, digest: true };
export async function getPrefs(env, userId) {
  await ensurePush(env);
  const r = await env.DB.prepare("SELECT prefs FROM bg WHERE user_id = ?").bind(userId).first();
  try { return { ...DEFAULT_PREFS, ...(r && r.prefs ? JSON.parse(r.prefs) : {}) }; } catch { return { ...DEFAULT_PREFS }; }
}
