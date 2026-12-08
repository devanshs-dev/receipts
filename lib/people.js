// recruiter memory: everyone you've dealt with, grouped, from your receipts
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
export function people(items) {
  const map = new Map();
  for (const i of items) {
    if (i.sample) continue;
    for (const raw of [i.contact, i.replyTo]) {
      const t = String(raw || "").trim(); if (!t) continue;
      const m = t.match(MAIL), email = m ? m[0].toLowerCase() : "";
      let name = t.replace(MAIL, "").replace(/[<>()"',;|]+/g, " ").replace(/\s+/g, " ").trim();
      if (/^(email|phone|call|number)\b/i.test(name)) name = "";
      const key = email || name.toLowerCase(); if (!key) continue;
      const p = map.get(key) || { key, name: "", email, phone: "", apps: [], last: 0 };
      if (!p.name && name && !/^\+?[\d\s-]{8,}$/.test(name)) p.name = name; else if (/^\+?[\d\s-]{8,}$/.test(name)) p.phone = name;
      if (!p.apps.some(a => a.id === i.id)) {
        const t2 = Math.max(0, ...(i.events || []).map(e => e.t || 0), i.updated || 0);
        p.apps.push({ id: i.id, company: i.company, role: i.role, status: i.status }); p.last = Math.max(p.last, t2);
      }
      map.set(key, p);
    }
  }
  return [...map.values()].map(p => ({ ...p, name: p.name || (p.email ? p.email.split("@")[0].replace(/[._-]+/g, " ") : "") })).sort((a, b) => b.last - a.last);
}
