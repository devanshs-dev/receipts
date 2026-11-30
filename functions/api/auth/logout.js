import { cookies, sha256, setCookie, sameOrigin, json } from "../../../lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false }, 403);
  const tok = cookies(request).rc_sess;
  if (tok && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256(tok)).run();
  return json({ ok: true }, 200, { "set-cookie": setCookie("rc_sess", "", 0) });
}
