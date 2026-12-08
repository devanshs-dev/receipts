// receipts. auto-capture v3: works on ANY site. no email needed.
// 1) you click a final "submit application" -> we watch for the confirmation and log it.
// 2) you click plain "apply" (it opens another site) -> we remember the job, then log it when that site says "thanks for applying".
// 3) a site that shows no confirmation -> one tap "I applied ✓".
(() => {
  if (window.top !== window) return;
  const KNOWN = /(linkedin|naukri|internshala|indeed|wellfound|angel\.co|unstop|instahyre|cutshort|glassdoor|foundit|greenhouse|lever\.co|myworkdayjobs|ashbyhq|smartrecruiters|workable|breezy|bamboohr|recruitee|jobvite|icims|taleo|successfactors|zohorecruit|keka|darwinbox)/i;
  const JOBURL = /(job|career|apply|position|opening|vacanc|hiring|intern|opportunit|recruit|talent|joinus|join-us|work-with)/i;
  const OK = /(your application (was|has been|is) (sent|submitted|received)|application (submitted|sent|received)( successfully)?|successfully (applied|submitted)|you('ve| have) (successfully )?applied|thank(s| you) for (applying|your application|your interest in)|we('ve| have) received your application|application complete|applied successfully)/i;
  const FINAL = /\b(submit|send)\b.{0,20}\b(application|resume|cv)\b|^\s*(submit|send|finish|complete|confirm|review and submit)\b|easy apply|apply with|submit$/i;
  const APPLY = /^\s*(apply( now| here| for this job| on company site| on employer site)?|i('m| am) interested|quick apply)\s*$/i;
  const THANKURL = /(thank|confirm|success|submitted|applied|complete|received)/i;
  let last = null, armed = 0, sent = new Set(), timer = null, prompted = false;

  const isJobPage = () => KNOWN.test(location.hostname) || JOBURL.test(location.pathname + " " + document.title) || !!document.querySelector('script[type="application/ld+json"]') && /JobPosting/.test([...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent).join(" ").slice(0, 60000));
  const remember = () => { try { if (!isJobPage() || OK.test((document.body.innerText || "").slice(0, 6000))) return; const g = window.__rcGrab(); if (g.role || g.text.length > 200) last = { ...g, url: location.href.split("#")[0] }; } catch {} };
  const toast = (msg, actions) => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;z-index:2147483647;right:18px;bottom:18px;max-width:340px;background:#ffe23d;color:#1a1600;font:700 14px system-ui,sans-serif;padding:12px 14px;border-radius:12px;border:2px solid #121433;box-shadow:0 6px 0 #121433;transform:translateY(20px);opacity:0;transition:.35s cubic-bezier(.2,1.4,.4,1)";
    const t = document.createElement("div"); t.textContent = msg; d.appendChild(t);
    const kill = () => { d.style.opacity = "0"; setTimeout(() => d.remove(), 400); };
    if (actions) { const row = document.createElement("div"); row.style.cssText = "display:flex;gap:8px;margin-top:8px"; actions.forEach(([label, fn]) => { const b = document.createElement("button"); b.textContent = label; b.style.cssText = "font:800 13px system-ui;border:2px solid #121433;background:#fff;border-radius:99px;padding:5px 12px;cursor:pointer"; b.onclick = () => { fn(); kill(); }; row.appendChild(b); }); d.appendChild(row); }
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = "none"; d.style.opacity = "1"; });
    setTimeout(kill, actions ? 16000 : 4200);
  };
  const log = job => {
    if (!job) return; const key = (job.url || location.href) + "|" + (job.role || job.title);
    if (sent.has(key)) return; sent.add(key);
    chrome.runtime.sendMessage({ type: "applied", job: { company: job.company, role: job.role, location: job.location, url: job.url || location.href.split("#")[0], title: job.title || document.title, text: (job.text || "").slice(0, 12000), platform: job.platform } }, r => {
      if (chrome.runtime.lastError) return;
      if (r && r.ok) toast(r.dup ? "🧾 already on your board: " + (r.company || "") : "🧾 receipt printed: " + (r.company || "saved"));
      else if (r && r.signin) toast("receipts.: open receipts-28k.pages.dev and sign in once to auto-save");
      else toast("receipts. couldn't save that one. use the toolbar button");
    });
  };
  const stored = () => new Promise(res => { try { chrome.storage.local.get("intent", v => res(v.intent && Date.now() - v.intent.t < 45 * 60000 ? v.intent.job : null)); } catch { res(null); } });
  const confirmed = async () => {
    const txt = ((document.querySelector('[role="dialog"]') || document.body).innerText || "").slice(0, 20000);
    const recent = armed && Date.now() - armed < 120000;
    const urlHit = recent && THANKURL.test(location.pathname) && !THANKURL.test(armed_url);
    if (!OK.test(txt) && !urlHit) return false;
    const intent = await stored();
    if (!(recent || isJobPage() || intent)) return false;
    const job = last && (recent || isJobPage()) ? last : intent;
    if (!job) return false;
    log(job); try { chrome.storage.local.remove("intent"); } catch {} return true;
  };
  let armed_url = location.pathname;
  const check = () => { remember(); confirmed(); };
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(check, 700); }).observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(check, 1500);

  document.addEventListener("click", e => {
    const el = e.target.closest && e.target.closest('button,a,input[type=submit],input[type=button],[role=button]'); if (!el) return;
    const txt = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().slice(0, 60); if (!txt) return;
    if (FINAL.test(txt) && !APPLY.test(txt)) {
      remember(); armed = Date.now(); armed_url = location.pathname; const snap = last;
      setTimeout(() => { if (snap && !sent.has((snap.url || "") + "|" + (snap.role || snap.title))) toast("did that go through? " + (snap.role || "this job") + (snap.company ? " @ " + snap.company : ""), [["I applied ✓", () => log(snap)], ["no", () => {}]]); }, 9000);
    } else if (APPLY.test(txt)) {
      remember(); if (last) { try { chrome.storage.local.set({ intent: { t: Date.now(), job: last } }); } catch {} }
      if (!prompted && last) { prompted = true; const snap = last; setTimeout(() => toast("applying to " + (snap.role || "this job") + (snap.company ? " @ " + snap.company : "") + "?", [["I applied ✓", () => log(snap)], ["not yet", () => {}]]), 6000); }
    }
  }, true);
  document.addEventListener("submit", e => {
    const f = e.target; if (!f || !(f.querySelector && (f.querySelector('input[type=file]') || /apply|application|resume|cover/i.test((f.innerText || "").slice(0, 600) + (f.action || ""))))) return;
    if (!isJobPage()) return; remember(); armed = Date.now(); armed_url = location.pathname;
  }, true);
})();
