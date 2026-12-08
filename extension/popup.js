const BASE = "https://receipts-28k.pages.dev";
const $ = id => document.getElementById(id);
const say = (t, c = "") => { $("msg").textContent = t; $("msg").className = "msg " + c; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const detect = u => { try { const h = new URL(u).hostname; const m = [["linkedin","LinkedIn"],["naukri","Naukri"],["internshala","Internshala"],["indeed","Indeed"],["wellfound","Wellfound"],["angel.co","Wellfound"],["unstop","Unstop"],["instahyre","Instahyre"],["cutshort","Cutshort"]].find(([k]) => h.includes(k)); return m ? m[1] : "Company site"; } catch { return ""; } };

let tabUrl = "", extra = { summary: "", points: [] };

async function api(path, opts = {}) {
  return fetch(BASE + path, { credentials: "include", ...opts, headers: { "content-type": "application/json", ...(opts.headers || {}) } });
}

(async () => {
  try {
    const me = await (await api("/api/me")).json();
    if (!me.user) { say(""); $("signin").hidden = false; $("openSite").onclick = () => chrome.tabs.create({ url: BASE }); return; }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabUrl = tab.url || "";
    let page = { text: "", title: tab.title || "" };
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["grab.js"] });
      const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.__rcGrab() });
      page = res.result;
    } catch { /* page can't be read (chrome:// etc.) */ }
    $("jd").value = page.text.trim();
    $("platform").value = page.platform || detect(tabUrl);
    $("company").value = page.company || "";
    $("role").value = page.role || "";
    $("location").value = page.location || "";
    $("f").hidden = false;
    say("signed in as " + me.user.email + (page.text.length >= 80 ? ". tip: select just the JD text for cleaner results." : ". couldn't read much text from this page."));
  } catch { say("couldn't reach receipts. check your internet.", "err"); }
})();

$("ai").onclick = async () => {
  const jd = $("jd").value.trim();
  if (jd.length < 80) return say("need more job text (80+ characters) for AI fill.", "err");
  $("ai").disabled = true; say("reading the job…");
  try {
    const r = await api("/api/extract", { method: "POST", body: JSON.stringify({ jd, url: tabUrl }) });
    if (!r.ok) throw 0;
    const d = await r.json();
    if (d.company) $("company").value = d.company;
    if (d.role) $("role").value = d.role;
    if (d.location) $("location").value = d.location;
    extra = { summary: d.summary || "", points: Array.isArray(d.points) ? d.points : [] };
    say("filled. check it, then save.", "ok");
  } catch { say("AI fill failed. type company + role yourself.", "err"); }
  $("ai").disabled = false;
};

$("f").onsubmit = async e => {
  e.preventDefault();
  const now = Date.now(), t = new Date(), f = new Date(); f.setDate(f.getDate() + 7);
  const rec = { id: uid(), company: $("company").value.trim(), role: $("role").value.trim(), platform: $("platform").value.trim(), location: $("location").value.trim(), applied: ymd(t), status: "applied", follow: ymd(f), contact: "", summary: extra.summary, points: extra.points, wrote: "", notes: "", jd: $("jd").value.trim().slice(0, 12000), url: tabUrl, created: now, updated: now, source: "extension", events: [{ id: "x" + uid(), t: now, type: "applied", kind: "applied", title: "saved from the extension", src: "extension" }] };
  $("f").querySelector("button[type=submit]").disabled = true; say("saving…");
  try {
    const r = await api("/api/receipts", { method: "POST", body: JSON.stringify({ items: [rec] }) });
    if (!r.ok) throw 0;
    say("saved ✓ it's in your receipts now.", "ok");
    setTimeout(() => window.close(), 1200);
  } catch { say("couldn't save. are you signed in on the site?", "err"); $("f").querySelector("button[type=submit]").disabled = false; }
};
