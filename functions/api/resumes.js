import { json, getUser, sameOrigin, rand } from "../../lib/auth.js";
import { ensure, listResumes, uid } from "../../lib/store.js";
const MAX = 1200000; // bytes of the file
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  return json({ resumes: await listResumes(env, u.id, new URL(request.url).origin) });
}
// body: {name, tag, filename?, mime?, data? (base64), link?, text?}  OR {id, action:"default"|"delete"|"rename", name?, tag?, text?}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  await ensure(env);
  let b = {}; try { b = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const s = (v, n) => String(v || "").slice(0, n);
  if (b.id && b.action) {
    if (b.action === "delete") await env.DB.prepare("DELETE FROM resumes WHERE user_id = ? AND id = ?").bind(u.id, b.id).run();
    if (b.action === "default") await env.DB.batch([env.DB.prepare("UPDATE resumes SET is_default = 0 WHERE user_id = ?").bind(u.id), env.DB.prepare("UPDATE resumes SET is_default = 1 WHERE user_id = ? AND id = ?").bind(u.id, b.id)]);
    if (b.action === "edit") await env.DB.prepare("UPDATE resumes SET name = ?, tag = ?, text = COALESCE(?, text) WHERE user_id = ? AND id = ?").bind(s(b.name, 80) || "resume", s(b.tag, 40), b.text != null ? s(b.text, 8000) : null, u.id, b.id).run();
    if (b.action === "reshare") await env.DB.prepare("UPDATE resumes SET share = ? WHERE user_id = ? AND id = ?").bind(rand(12), u.id, b.id).run();
    return json({ resumes: await listResumes(env, u.id, new URL(request.url).origin) });
  }
  const link = /^https:\/\/[^\s"<>]+$/.test(b.link || "") ? s(b.link, 500) : "";
  let data = "", filename = "", mime = "", size = 0;
  if (b.data) {
    mime = s(b.mime, 80);
    if (!/^(application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application\/msword|image\/(png|jpeg))$/.test(mime)) return json({ error: "PDF, Word or image only" }, 400);
    data = String(b.data).replace(/^data:[^,]*,/, "");
    size = Math.floor(data.length * 3 / 4);
    if (size > MAX) return json({ error: "file too big (max 1.2 MB). export a lighter PDF" }, 413);
    filename = s(b.filename, 120).replace(/[^\w .()-]/g, "_") || "resume.pdf";
  }
  if (!data && !link) return json({ error: "add a file or a link" }, 400);
  const { results: cnt } = await env.DB.prepare("SELECT COUNT(*) AS n FROM resumes WHERE user_id = ?").bind(u.id).all();
  if (cnt[0].n >= 12) return json({ error: "max 12 resumes" }, 400);
  await env.DB.prepare("INSERT INTO resumes (user_id,id,name,tag,filename,mime,size,data,link,text,share,is_default,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(u.id, uid(), s(b.name, 80) || filename || "resume", s(b.tag, 40), filename, mime, size, data, link, s(b.text, 8000), rand(12), cnt[0].n === 0 ? 1 : 0, Date.now()).run();
  return json({ resumes: await listResumes(env, u.id, new URL(request.url).origin) });
}
