// shared AI helper (same providers as extract.js)
export function configured(env) {
  const p = (env.AI_PROVIDER || "anthropic").toLowerCase();
  const key = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, gemini: env.GEMINI_API_KEY }[p];
  const needsModel = p !== "anthropic" && !env.AI_MODEL;
  return { p, ok: !!key && !needsModel && ["anthropic", "openai", "gemini"].includes(p), key };
}

async function callModelOnce(p, key, env, prompt) {
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: env.AI_MODEL || "claude-haiku-5-5", max_tokens: 700, messages: [{ role: "user", content: prompt }] }),
    });
    if (!r.ok) throw new Error("anthropic " + r.status);
    const d = await r.json();
    return (d.content || []).map((b) => b.text || "").join("");
  }
  if (p === "openai") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ model: env.AI_MODEL, messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" } }),
    });
    if (!r.ok) throw new Error("openai " + r.status);
    const d = await r.json();
    return d.choices?.[0]?.message?.content || "";
  }
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.AI_MODEL)}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }),
    }
  );
  if (!r.ok) throw new Error("gemini " + r.status);
  const d = await r.json();
  return d.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "";
}


export async function callModel(p, key, env, prompt) {
  for (let i = 0; ; i++) {
    try { return await callModelOnce(p, key, env, prompt); }
    catch (e) { if (i >= 2 || !/ (429|500|503)$/.test(String(e.message))) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
}
