const BASE = "https://receipts-28k.pages.dev";
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const api = (p, o = {}) => fetch(BASE + p, { credentials: "include", ...o, headers: { "content-type": "application/json" } });

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== "applied") return;
  (async () => {
    const { done = [] } = await chrome.storage.local.get("done");
    const key = msg.job.url + "|" + msg.job.role;
    if (done.includes(key)) return reply({ ok: true, company: msg.job.company, dup: true });
    const me = await (await api("/api/me")).json().catch(() => ({}));
    if (!me.user) return reply({ signin: true });
    const j = msg.job; let x = {};
    if ((j.text || "").length >= 80) { try { const r = await api("/api/extract", { method: "POST", body: JSON.stringify({ jd: j.text, url: j.url }) }); if (r.ok) x = await r.json(); } catch {} }
    const now = Date.now(), t = new Date(), f = new Date(); f.setDate(f.getDate() + 7);
    const rec = { id: uid(), company: x.company || j.company || "unknown company", role: x.role || j.role || "role", platform: j.platform || "Company site", location: x.location || j.location || "", applied: ymd(t), status: "applied", follow: ymd(f), followAuto: true, contact: "", summary: x.summary || "", points: x.points || [], wrote: "", notes: "", jd: (j.text || "").slice(0, 12000), url: /^https:\/\//.test(j.url) ? j.url : "", created: now, updated: now, source: "extension",
      events: [{ id: "x" + uid(), t: now, type: "applied", kind: "applied", title: "auto-captured when you hit apply on " + (j.platform || "the site"), src: "extension" }] };
    const r = await api("/api/receipts", { method: "POST", body: JSON.stringify({ items: [rec] }) });
    if (!r.ok) return reply({ ok: false });
    await chrome.storage.local.set({ done: [...done, key].slice(-500) });
    chrome.action.setBadgeText({ text: "✓" }); chrome.action.setBadgeBackgroundColor({ color: "#0a9e5f" });
    setTimeout(() => chrome.action.setBadgeText({ text: "" }), 6000);
    reply({ ok: true, company: rec.company });
  })();
  return true;
});
