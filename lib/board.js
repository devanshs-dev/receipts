// friends board + calendar feed storage. one row per user.
import { rand } from "./auth.js";
let ready = false;
export async function ensureBoard(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS boards (user_id TEXT PRIMARY KEY, token TEXT, show TEXT DEFAULT 'names', title TEXT DEFAULT '', enabled INTEGER DEFAULT 0, cal TEXT DEFAULT '')"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS cheers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT, emoji TEXT, msg TEXT, t INTEGER, seen INTEGER DEFAULT 0, ip TEXT)"),
  ]);
  ready = true;
}
export async function getBoard(env, userId) {
  await ensureBoard(env);
  return (await env.DB.prepare("SELECT * FROM boards WHERE user_id = ?").bind(userId).first()) || { user_id: userId, token: "", show: "names", title: "", enabled: 0, cal: "" };
}
export async function saveBoard(env, b) {
  await ensureBoard(env);
  await env.DB.prepare("INSERT INTO boards (user_id,token,show,title,enabled,cal) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET token=excluded.token, show=excluded.show, title=excluded.title, enabled=excluded.enabled, cal=excluded.cal")
    .bind(b.user_id, b.token || "", b.show === "stats" ? "stats" : "names", String(b.title || "").slice(0, 60), b.enabled ? 1 : 0, b.cal || "").run();
}
export const newToken = () => rand(12);
export async function listCheers(env, userId) {
  await ensureBoard(env);
  const { results } = await env.DB.prepare("SELECT id,name,emoji,msg,t,seen FROM cheers WHERE user_id = ? ORDER BY t DESC LIMIT 30").bind(userId).all();
  return results;
}
