const BASE = "https://receipts-28k.pages.dev";
const api = (p, o = {}) => fetch(BASE + p, { credentials: "include", ...o, headers: { "content-type": "application/json" } });
const badge = (txt, color) => { chrome.action.setBadgeText({ text: txt }); chrome.action.setBadgeBackgroundColor({ color }); setTimeout(() => chrome.action.setBadgeText({ text: "" }), 6000); };

async function send(job, source) {
  const { done = [] } = await chrome.storage.local.get("done");
  const key = (job.url || "") + "|" + (job.role || job.title || "");
  if (done.includes(key)) return { ok: true, company: job.company, dup: true };
  const me = await (await api("/api/me")).json().catch(() => ({}));
  if (!me.user) return { signin: true };
  const r = await api("/api/capture", { method: "POST", body: JSON.stringify({ ...job, source }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) return { ok: false, error: d.error, reply: d.reply };
  await chrome.storage.local.set({ done: [...done, key].slice(-500) });
  badge("✓", "#0a9e5f");
  return d;
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== "applied") return;
  send(msg.job, "extension").then(reply).catch(() => reply({ ok: false }));
  return true;
});

// right-click menu + keyboard shortcut: save whatever job page you're on
async function saveTab(tab) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["grab.js"] });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.__rcGrab() });
    const g = res.result, r = await send({ company: g.company, role: g.role, location: g.location, url: tab.url, title: tab.title, text: g.text, platform: g.platform }, "extension");
    badge(r.ok ? "✓" : "!", r.ok ? "#0a9e5f" : "#ff2d55");
  } catch { badge("!", "#ff2d55"); }
}
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.create({ id: "rc-save", title: "save this job to receipts.", contexts: ["page", "selection", "link"] }));
chrome.contextMenus.onClicked.addListener((info, tab) => { if (info.menuItemId === "rc-save" && tab) saveTab(tab); });
chrome.commands.onCommand.addListener(async cmd => { if (cmd === "save-job") { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); if (tab) saveTab(tab); } });
