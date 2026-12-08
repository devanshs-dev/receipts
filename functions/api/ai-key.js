// bring your own free Gemini key: unlimited-ish ana, and it never touches the shared quota.
import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { ai, ownKey, setOwnKey, usage, AIError } from "../../lib/limits.js";
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  return json(await usage(env, u.id));
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  let b = {}; try { b = await request.json(); } catch {}
  const key = String(b.key || "").trim();
  if (!key) { await setOwnKey(env, u.id, ""); return json(await usage(env, u.id)); }
  if (!/^[\w-]{20,80}$/.test(key)) return json({ error: "bad_key", reply: "that doesn't look like a Gemini key. it's a long string starting with AIza." }, 400);
  const prev = await ownKey(env, u.id);
  await setOwnKey(env, u.id, key);
  try { await ai(env, u.id, 'Reply with only this JSON: {"ok":true}', { max: 20 }); }
  catch (e) { await setOwnKey(env, u.id, prev); return json({ error: "own_key_bad", reply: e instanceof AIError && e.code === "own_key_bad" ? "google rejected that key. copy it again from aistudio.google.com/apikey." : "couldn't test the key right now, try again in a minute." }, 400); }
  return json(await usage(env, u.id));
}
