// numbers for the weekly recap, the friends board and the weekly push. IST dates.
const DAY = 864e5;
export const istDay = t => new Date(t + 198e5).toISOString().slice(0, 10);
const back = (d, n) => istDay(new Date(d + "T12:00:00Z").getTime() - n * DAY - 198e5 + 6 * 36e5);
const HEARD = ["assessment", "call", "interview", "offer", "rejected"];

export function stats(items, now = Date.now()) {
  const today = istDay(now), wk = back(today, 6);
  const real = items.filter(i => !i.sample);
  const n = s => real.filter(i => i.status === s).length;
  const perDay = {}; real.forEach(i => { if (i.applied) perDay[i.applied] = (perDay[i.applied] || 0) + 1; });
  // streak: consecutive days with an application, counting back from today (or yesterday if today is still empty)
  let d = perDay[today] ? today : back(today, 1), streak = 0;
  while (perDay[d]) { streak++; d = back(d, 1); }
  let best = 0, run = 0; // longest streak ever
  Object.keys(perDay).sort().forEach((k, i, a) => { run = i && back(k, 1) === a[i - 1] ? run + 1 : 1; best = Math.max(best, run); });
  const evWeek = [];
  real.forEach(i => (i.events || []).forEach(e => { if (e.type === "email" && e.t >= now - 7 * DAY && HEARD.includes(e.kind)) evWeek.push({ company: i.company, kind: e.kind, title: e.title }); }));
  const plat = {};
  real.forEach(i => { const p = i.platform || "Other"; (plat[p] = plat[p] || { n: 0, heard: 0 }).n++; if (HEARD.includes(i.status)) plat[p].heard++; });
  const ranked = Object.entries(plat).map(([name, v]) => ({ name, n: v.n, heard: v.heard, rate: v.heard / v.n })).sort((a, b) => b.rate - a.rate || b.n - a.n);
  const bestPlat = ranked.find(p => p.n >= 2 && p.heard > 0) || null;
  const days14 = Array.from({ length: 14 }, (_, k) => perDay[back(today, 13 - k)] || 0);
  const heard = real.filter(i => HEARD.includes(i.status)).length;
  return {
    total: real.length, week: real.filter(i => i.applied && i.applied >= wk).length,
    repliesWeek: evWeek.length, callsWeek: evWeek.filter(e => e.kind === "call" || e.kind === "interview").length, assessWeek: evWeek.filter(e => e.kind === "assessment").length,
    offers: n("offer"), rejected: n("rejected"), ghosted: n("ghosted"), interviews: n("call") + n("interview"),
    heard, rate: real.length ? Math.round(heard / real.length * 100) : 0, ghostRate: real.length ? Math.round(n("ghosted") / real.length * 100) : 0,
    streak, bestStreak: best, bestPlatform: bestPlat, days14,
    stages: { applied: n("applied"), assessment: n("assessment"), call: n("call"), interview: n("interview"), offer: n("offer"), rejected: n("rejected"), ghosted: n("ghosted") },
  };
}
