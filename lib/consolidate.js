// Merges duplicate receipts (same company + compatible role), dedupes events,
// recomputes status / applied date / auto follow-ups. Never drops data: fields are unioned.
export const RANK = { applied: 0, ghosted: 1, rejected: 1, assessment: 2, call: 3, interview: 4, offer: 5 };
export const GHOST_DAYS = 30;
export const STATUSES = Object.keys(RANK);
export const norm = s => String(s || "").toLowerCase()
  .replace(/\b(private|pvt|limited|ltd|llp|inc|technologies|technology|solutions|global|india)\b/g, " ")
  .replace(/[^a-z0-9]+/g, " ").trim();
const roleN = r => (r === "role not in email" ? "" : norm(r));
export const sameCo = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))); };
export const sameRole = (a, b) => { a = roleN(a); b = roleN(b); return !a || !b || a === b || a.includes(b) || b.includes(a); };

const DAY = 864e5;
const ymd = t => new Date(t + 5.5 * 36e5).toISOString().slice(0, 10); // IST date
const addDays = (d, n) => ymd(new Date(d + "T12:00:00Z").getTime() + n * DAY - 5.5 * 36e5 + 6 * 36e5);

export function dedupeEvents(evs) {
  const byId = new Map();
  for (const e of evs || []) if (e && e.id && !byId.has(e.id)) byId.set(e.id, e);
  const out = [], seen = new Set();
  for (const e of [...byId.values()].sort((a, b) => a.t - b.t)) {
    const k = (e.type || "") + "|" + (e.kind || "") + "|" + String(e.title || "").toLowerCase() + "|" + ymd(e.t || 0);
    if (seen.has(k)) continue;
    seen.add(k); out.push(e);
  }
  return out;
}

const FIELDS = ["company", "role", "platform", "location", "contact", "summary", "wrote", "notes", "jd", "url", "replyTo"];
function merge(a, b) {
  const m = { ...a };
  for (const f of FIELDS) {
    if (f === "role") { if (!roleN(m.role) && roleN(b.role)) m.role = b.role; continue; }
    if (!m[f] && b[f]) m[f] = b[f];
  }
  if ((!m.points || !m.points.length) && b.points && b.points.length) m.points = b.points;
  if (b.applied && (!m.applied || b.applied < m.applied)) m.applied = b.applied;
  if (b.follow && !b.followAuto && (m.followAuto || !m.follow)) { m.follow = b.follow; m.followAuto = false; }
  m.events = [...(m.events || []), ...(b.events || [])];
  m.statusCandidates = [...(m.statusCandidates || [a.status]), b.status];
  m.created = Math.min(a.created || Date.now(), b.created || Date.now());
  m.updated = Math.max(a.updated || 0, b.updated || 0);
  if (a.source === "gmail" && b.source !== "gmail") m.source = b.source || "manual";
  return m;
}

const istToday = () => ymd(Date.now());
const dayDiff = d => Math.round((new Date(istToday() + "T12:00:00Z") - new Date(d + "T12:00:00Z")) / DAY);
export const needsGhost = r => !r.sample && r.status === "applied" && !!r.applied && dayDiff(r.applied) >= GHOST_DAYS && !(r.events || []).some(e => e.kind === "ghosted");

export function finalize(r) {
  if (r.replyTo && /no-?reply|internshala\.com|linkedin\.com|naukri\.com|indeed\.com|unstop\.com|notification|mailer/.test(r.replyTo)) r.replyTo = "";
  r.events = dedupeEvents(r.events);
  // status: offer wins; else the latest status-bearing event; else highest rank seen
  const cands = (r.statusCandidates || [r.status]).filter(s => s in RANK);
  delete r.statusCandidates;
  const evs = r.events.filter(e => e.kind in RANK && (e.type === "email" || e.type === "status"));
  let st = cands.reduce((x, y) => (RANK[y] > RANK[x] ? y : x), cands[0] || r.status || "applied");
  if (evs.length) {
    const last = evs[evs.length - 1].kind;
    const lastManual = [...r.events].reverse().find(e => e.type === "status" && e.kind);
    st = lastManual && lastManual.t >= evs[evs.length - 1].t ? lastManual.kind : last;
  }
  if (cands.includes("offer")) st = "offer";
  r.status = st;
  // auto-ghost: 30+ days, still just "applied", never moved by anyone → ghosted (a later reply or a manual move revives it)
  if (needsGhost(r)) { r.events.push({ id: "ghost", t: Date.now(), type: "status", kind: "ghosted", title: "no reply in " + GHOST_DAYS + " days. moved to ghosted", src: "auto" }); r.status = "ghosted"; }
  // applied date for gmail-only: earliest "applied" event, else earliest event
  if (r.source === "gmail" && r.events.length) {
    const ap = r.events.find(e => e.kind === "applied") || r.events[0];
    const d = ymd(ap.t);
    if (!r.applied || d < r.applied) r.applied = d;
  }
  // auto follow-up
  const active = ["applied", "assessment", "call", "interview"].includes(r.status);
  if (!active) { if (r.followAuto) r.follow = ""; }
  else if (!r.follow || r.followAuto) {
    const lastT = r.events.length ? r.events[r.events.length - 1].t : new Date((r.applied || ymd(Date.now())) + "T12:00:00Z").getTime();
    const due = r.events.filter(e => e.due).map(e => e.due.slice(0, 10)).sort().pop();
    let f;
    if (r.status === "assessment" && due) f = due;
    else if (r.status === "applied") f = addDays(ymd(lastT), 7);
    else f = addDays(due || ymd(lastT), 3);
    r.follow = f; r.followAuto = true;
  }
  return r;
}

export async function consolidate(env, uid) {
  const { results } = await env.DB.prepare("SELECT id, data FROM receipts WHERE user_id = ? AND deleted = 0").bind(uid).all();
  const items = results.map(x => { try { return JSON.parse(x.data); } catch { return null; } }).filter(Boolean);
  const before = new Map(items.map(i => [i.id, JSON.stringify(i)]));
  // manual/extension first so their ids + fields win; then oldest first
  items.sort((a, b) => ((a.source === "gmail") - (b.source === "gmail")) || ((a.created || 0) - (b.created || 0)));
  const keep = [], gone = [];
  for (const it of items) {
    if (it.sample) { keep.push(it); continue; }
    const k = keep.find(x => !x.sample && sameCo(x.company, it.company) && sameRole(x.role, it.role));
    if (k) { Object.assign(k, merge(k, it)); gone.push(it.id); } else keep.push({ ...it });
  }
  const now = Date.now(), stmts = [];
  for (const r of keep) {
    finalize(r);
    const s = JSON.stringify(r);
    if (s !== before.get(r.id)) { r.updated = Math.max(r.updated || 0, now); stmts.push(env.DB.prepare("UPDATE receipts SET data = ?, updated = ? WHERE user_id = ? AND id = ?").bind(JSON.stringify(r), r.updated, uid, r.id)); }
  }
  for (const id of gone) stmts.push(env.DB.prepare("UPDATE receipts SET deleted = 1, updated = ? WHERE user_id = ? AND id = ?").bind(now, uid, id));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { merged: gone.length, changed: stmts.length - gone.length };
}
