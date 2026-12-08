import { getUser } from "../../../lib/auth.js";
import { ensure } from "../../../lib/store.js";
const bin = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
export async function onRequestGet({ request, env, params }) {
  const u = await getUser(request, env); if (!u) return new Response("sign in", { status: 401 });
  await ensure(env);
  const r = await env.DB.prepare("SELECT filename, mime, data FROM resumes WHERE user_id = ? AND id = ?").bind(u.id, params.id).first();
  if (!r || !r.data) return new Response("not found", { status: 404 });
  const dl = new URL(request.url).searchParams.has("dl");
  return new Response(bin(r.data), { headers: { "content-type": r.mime, "content-disposition": (dl ? "attachment" : "inline") + `; filename="${r.filename.replace(/"/g, "")}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
