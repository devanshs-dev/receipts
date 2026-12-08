// Called every ~15 min by the receipts-cron worker. Each call handles the next user
// that hasn't been checked in 14+ min: background Gmail sync, reply alerts,
// deadline reminders, morning digest. Safe to call publicly (idempotent + rate limited per user).
import { json } from "../../lib/auth.js";
import { ensurePush, notify, getPrefs } from "../../lib/push.js";
import { syncBox } from "../../lib/gmailsync.js";
import { listItems } from "../../lib/store.js";
import { consolidate } from "../../lib/consolidate.js";
import { stats } from "../../lib/stats.js";

const IST = () => new Date(Date.now() + 198e5);
const icon = { applied: "📨", assessment: "📝", call: "📞", interview: "🎤", offer: "🎉", rejected: "💔" };

async function run(env) {
  await ensurePush(env);
  await env.DB.prepare("INSERT OR IGNORE INTO bg (user_id,last) SELECT user_id, 0 FROM gmail").run();
  const due = await env.DB.prepare("SELECT b.user_id AS id, b.digest FROM bg b WHERE b.last < ? ORDER BY b.last ASC LIMIT 1").bind(Date.now() - 14 * 60000).first();
  if (!due) return { user: null };
  await env.DB.prepare("UPDATE bg SET last = ? WHERE user_id = ?").bind(Date.now(), due.id).run();
  const u = await env.DB.prepare("SELECT id, email, name FROM users WHERE id = ?").bind(due.id).first();
  if (!u) return { user: null };
  const prefs = await getPrefs(env, u.id);
  const out = [], now = IST(), today = now.toISOString().slice(0, 10);

  // 1) background Gmail sync (inbox every run, sent once an hour)
  const g = await env.DB.prepare("SELECT 1 AS x FROM gmail WHERE user_id = ?").bind(u.id).first();
  if (g) {
    for (const box of now.getUTCMinutes() < 15 ? ["in", "sent"] : ["in"]) {
      const [st, r] = await syncBox(env, u, { box });
      if (st === 401 && r.error === "reconnect") { out.push({ id: "reconnect_" + today.slice(0, 8) + Math.floor(now.getUTCDate() / 7), title: "Gmail needs a quick reconnect 🔌", body: "google pauses test apps every 7 days. one tap on receipts fixes it.", url: "/" }); break; }
      if (st === 200 && prefs.replies && box === "in") {
        const seen = new Set();
        for (const f of r.fresh || []) {
          if (seen.has(f.id + f.kind)) continue; seen.add(f.id + f.kind);
          out.push({ id: "re_" + f.id + "_" + f.kind + "_" + today, title: (icon[f.kind] || "✉️") + " " + f.company, body: f.title, url: "/?open=" + encodeURIComponent(f.id) });
        }
      }
    }
  }
  // 2) auto-ghost sweep, then deadline reminders + 3) morning digest
  try { await consolidate(env, u.id); } catch {}
  const items = await listItems(env, u.id);
  const act = items.filter(i => ["applied", "assessment", "call", "interview"].includes(i.status));
  if (prefs.deadlines) {
    for (const i of act) for (const e of i.events || []) {
      if (!e.due) continue;
      const at = new Date(e.due.length > 10 ? e.due + ":00+05:30" : e.due + "T23:59:00+05:30").getTime(), h = (at - Date.now()) / 36e5;
      if (h < 0) continue;
      if (h <= 3) out.push({ id: "due3_" + e.id, title: "⏰ " + i.company + (e.kind === "assessment" ? ": assessment due soon" : ": starts in ~" + Math.max(1, Math.round(h * 60)) + " min"), body: e.title, url: "/?open=" + encodeURIComponent(i.id) });
      else if (h <= 24) out.push({ id: "due24_" + e.id, title: "📅 tomorrow-ish: " + i.company, body: e.title, url: "/?open=" + encodeURIComponent(i.id) });
    }
  }
  if (prefs.digest && now.getUTCHours() >= 9 && due.digest !== today) {
    await env.DB.prepare("UPDATE bg SET digest = ? WHERE user_id = ?").bind(today, u.id).run();
    const fu = act.filter(i => i.follow && i.follow <= today);
    const dl = act.filter(i => (i.events || []).some(e => e.due && e.due.slice(0, 10) === today));
    const week = items.filter(i => i.applied && i.applied >= new Date(Date.now() + 198e5 - 7 * 864e5).toISOString().slice(0, 10)).length;
    if (fu.length || dl.length) out.push({ id: "digest_" + today, title: "☀️ gm! today on your hunt", body: [dl.length ? dl.length + " deadline" + (dl.length > 1 ? "s" : "") + " today (" + dl.slice(0, 2).map(i => i.company).join(", ") + ")" : "", fu.length ? fu.length + " follow-up" + (fu.length > 1 ? "s" : "") + " to send" : "", week ? week + " applied this week 🔥" : ""].filter(Boolean).join(" · "), url: "/#notes" });
  }
  if (prefs.digest && now.getUTCDay() === 1 && now.getUTCHours() >= 9) {
    const st = stats(items);
    if (st.total) out.push({ id: "weekly_" + today, title: "📊 your week on receipts.", body: [st.week + " applied", st.repliesWeek + " repl" + (st.repliesWeek === 1 ? "y" : "ies"), st.streak ? st.streak + "-day streak 🔥" : ""].filter(Boolean).join(" · ") + ". tap for your recap card.", url: "/?recap=1" });
  }
  const sent = await notify(env, u.id, out);
  return { user: true, notifs: sent };
}
export async function onRequest({ env, request }) {
  if (!["GET", "POST"].includes(request.method)) return json({ error: "method" }, 405);
  try { return json(await run(env)); } catch (e) { return json({ error: "cron_failed" }, 500); }
}
