// auto-capture: remembers the job you're looking at, and when the site says
// "application sent", saves it to receipts. by itself.
(() => {
  const OK = /(your application (was|has been) (sent|submitted)|application (submitted|sent|received) successfully|successfully applied|you('ve| have) (successfully )?applied|thank(s| you) for applying|application has been submitted|applied successfully)/i;
  let last = null, sentFor = new Set(), timer = null;
  const remember = () => { try { const g = window.__rcGrab(); if (g.role || g.text.length > 200) last = { ...g, url: location.href.split("?")[0] }; } catch {} };
  const toast = (msg) => {
    const d = document.createElement("div");
    d.textContent = msg;
    d.style.cssText = "position:fixed;z-index:2147483647;right:18px;bottom:18px;background:#ffe23d;color:#1a1600;font:700 14px system-ui;padding:12px 16px;border-radius:12px;border:2px solid #121433;box-shadow:0 6px 0 #121433;transform:translateY(20px);opacity:0;transition:.35s cubic-bezier(.2,1.4,.4,1)";
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = "none"; d.style.opacity = "1"; });
    setTimeout(() => { d.style.opacity = "0"; setTimeout(() => d.remove(), 400); }, 3800);
  };
  const check = () => {
    remember();
    const txt = (document.querySelector('[role="dialog"]') || document.body).innerText || "";
    if (!OK.test(txt.slice(0, 20000))) return;
    const job = last || (remember(), last);
    if (!job) return;
    const key = job.url + "|" + job.role;
    if (sentFor.has(key)) return;
    sentFor.add(key);
    chrome.runtime.sendMessage({ type: "applied", job }, (r) => {
      if (chrome.runtime.lastError) return;
      if (r && r.ok) toast("🧾 receipt printed: " + (r.company || job.company || "saved"));
      else if (r && r.signin) toast("receipts.: sign in at receipts-28k.pages.dev to auto-save");
    });
  };
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(check, 700); }).observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(check, 1500);
})();
