// public share link for a resume: /r/<token>
import { ensure } from "../../lib/store.js";
const bin = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
export async function onRequestGet({ env, params }) {
  if (!env.DB || !/^[a-f0-9]{24}$/.test(params.token || "")) return new Response("not found", { status: 404 });
  await ensure(env);
  const r = await env.DB.prepare("SELECT filename, mime, data FROM resumes WHERE share = ?").bind(params.token).first();
  if (!r || !r.data) return new Response("this resume link was removed", { status: 404 });
  return new Response(bin(r.data), { headers: { "content-type": r.mime, "content-disposition": `inline; filename="${r.filename.replace(/"/g, "")}"`, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
}
