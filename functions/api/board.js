import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { getBoard, saveBoard, newToken, listCheers } from "../../lib/board.js";

async function view(env, u, origin) {
  const b = await getBoard(env, u.id), cheers = await listCheers(env, u.id);
  return { enabled: !!b.enabled, show: b.show, title: b.title || "", url: b.enabled && b.token ? origin + "/b/" + b.token : "", calUrl: b.cal ? origin + "/cal/" + b.cal + ".ics" : "", cheers, unseen: cheers.filter(c => !c.seen).length };
}
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  return json(await view(env, u, new URL(request.url).origin));
}
// body: {action: on|off|settings|reshare|seen|cal_on|cal_off|cal_reshare, show?, title?}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  let a = {}; try { a = await request.json(); } catch {}
  const b = await getBoard(env, u.id);
  switch (a.action) {
    case "on": b.enabled = 1; b.token = b.token || newToken(); if (a.show) b.show = a.show; if (a.title != null) b.title = a.title; break;
    case "off": b.enabled = 0; break;
    case "settings": if (a.show) b.show = a.show; if (a.title != null) b.title = a.title; break;
    case "reshare": b.token = newToken(); break;
    case "cal_on": b.cal = b.cal || newToken() + newToken().slice(0, 4); break;
    case "cal_off": b.cal = ""; break;
    case "cal_reshare": b.cal = newToken() + newToken().slice(0, 4); break;
    case "seen": await env.DB.prepare("UPDATE cheers SET seen = 1 WHERE user_id = ?").bind(u.id).run(); break;
    default: return json({ error: "bad action" }, 400);
  }
  b.user_id = u.id;
  if (a.action !== "seen") await saveBoard(env, b);
  return json(await view(env, u, new URL(request.url).origin));
}
