// shared AI helper (same providers as extract.js)
async function aiErr(name, r) {
  const e = new Error(name + " " + r.status); e.status = r.status;
  try { e.body = (await r.text()).slice(0, 300); } catch { e.body = ""; }
  return e;
}
export function configured(env) {
  const p = (env.AI_PROVIDER || "anthropic").toLowerCase();
  const key = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, gemini: env.GEMINI_API_KEY }[p];
  const needsModel = p !== "anthropic" && !env.AI_MODEL;
  return { p, ok: !!key && !needsModel && ["anthropic", "openai", "gemini"].includes(p), key };
}

async function callModelOnce(p, key, env, prompt, opts = {}) {
  const files = (opts.files || []).filter(f => f && f.data && f.mime);
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: env.AI_MODEL || "claude-haiku-5-5", max_tokens: opts.max || 700, messages: [{ role: "user", content: files.length ? [...files.map(f => ({ type: f.mime.startsWith("image/") ? "image" : "document", source: { type: "base64", media_type: f.mime, data: f.data } })), { type: "text", text: prompt }] : prompt }] }),
    });
    if (!r.ok) throw await aiErr("anthropic", r);
    const d = await r.json();
    return (d.content || []).map((b) => b.text || "").join("");
  }
  if (p === "openai") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ model: env.AI_MODEL, messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" } }),
    });
    if (!r.ok) throw await aiErr("openai", r);
    const d = await r.json();
    return d.choices?.[0]?.message?.content || "";
  }
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.AI_MODEL)}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [...files.map(f => ({ inlineData: { mimeType: f.mime, data: f.data } })), { text: prompt }] }], generationConfig: { responseMimeType: "application/json", ...(opts.max ? { maxOutputTokens: opts.max } : {}) } }),
    }
  );
  if (!r.ok) throw await aiErr("gemini", r);
  const d = await r.json();
  return d.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "";
}


export async function callModel(p, key, env, prompt, opts = {}) {
  for (let i = 0; ; i++) {
    try { return await callModelOnce(p, key, env, prompt, opts); }
    catch (e) { if (i >= 1 || ![429, 500, 503].includes(e.status) || /per ?day|daily/i.test(e.body || "")) throw e; await new Promise(r => setTimeout(r, 1200 * (i + 1))); }
  }
}
