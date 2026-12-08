// the service worker calls this after a push ping to get what to show
import { json, getUser } from "../../lib/auth.js";
import { ensurePush } from "../../lib/push.js";
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin", items: [] }, 401);
  await ensurePush(env);
  const pending = new URL(request.url).searchParams.has("pending");
  const { results } = await env.DB.prepare(`SELECT id,t,title,body,url FROM notifs WHERE user_id = ? ${pending ? "AND shown = 0" : ""} ORDER BY t DESC LIMIT 30`).bind(u.id).all();
  if (pending && results.length) await env.DB.prepare("UPDATE notifs SET shown = 1 WHERE user_id = ? AND shown = 0").bind(u.id).run();
  return json({ items: results });
}
