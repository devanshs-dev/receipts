// private calendar feed: /cal/<token>.ics  (the token is the key, revoke it from your corner)
import { ensureBoard } from "../../lib/board.js";
import { listItems } from "../../lib/store.js";
import { makeIcs } from "../../lib/ics.js";
export async function onRequestGet({ env, params }) {
  const t = String(params.token || "").replace(/\.ics$/, "");
  if (!env.DB || !/^[a-f0-9]{28}$/.test(t)) return new Response("not found", { status: 404 });
  await ensureBoard(env);
  const row = await env.DB.prepare("SELECT user_id FROM boards WHERE cal = ?").bind(t).first();
  if (!row) return new Response("this calendar link was turned off", { status: 404 });
  const items = await listItems(env, row.user_id);
  return new Response(makeIcs(items), { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=600", "x-robots-tag": "noindex", "content-disposition": 'inline; filename="receipts.ics"' } });
}
