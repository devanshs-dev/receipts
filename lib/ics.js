// calendar feed (.ics): deadlines, calls, interviews + follow-up days. subscribe once, phone calendar stays current.
const esc = t => String(t || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\;").replace(/,/g, "\\,");
const fold = l => { const out = []; let s = l; while (s.length > 70) { out.push(s.slice(0, 70)); s = " " + s.slice(70); } out.push(s); return out.join("\r\n"); };
const stamp = t => new Date(t).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
const dateOnly = d => d.replace(/-/g, "");
const nextDay = d => new Date(new Date(d + "T12:00:00Z").getTime() + 864e5).toISOString().slice(0, 10);
const ACTIVE = ["applied", "assessment", "call", "interview"];
const WHAT = { assessment: "Assessment due", call: "Call", interview: "Interview", applied: "Deadline" };

export function makeIcs(items, now = Date.now()) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//receipts//job tracker//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:receipts. job hunt", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
  const cut = new Date(now - 14 * 864e5 + 198e5).toISOString().slice(0, 10);
  const add = (uid, title, desc, due, alarms) => {
    L.push("BEGIN:VEVENT", "UID:" + uid + "@receipts", "DTSTAMP:" + stamp(now));
    if (due.length > 10) { const st = new Date(due + ":00+05:30").getTime(); if (isNaN(st)) { L.length -= 3; return; } L.push("DTSTART:" + stamp(st), "DTEND:" + stamp(st + 36e5)); }
    else L.push("DTSTART;VALUE=DATE:" + dateOnly(due), "DTEND;VALUE=DATE:" + dateOnly(nextDay(due)));
    L.push("SUMMARY:" + esc(title)); if (desc) L.push("DESCRIPTION:" + esc(desc));
    for (const m of alarms) L.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(title), "TRIGGER:-PT" + m + "M", "END:VALARM");
    L.push("END:VEVENT");
  };
  for (const i of items) {
    if (i.sample || !ACTIVE.includes(i.status)) continue;
    for (const e of i.events || []) {
      if (!e.due || e.due.slice(0, 10) < cut) continue;
      const what = WHAT[e.kind] || "Deadline";
      add("due-" + i.id + "-" + e.id, what + ": " + i.company, [i.role, e.title, e.meet ? "Link: " + e.meet : ""].filter(Boolean).join("\n"), e.due, e.due.length > 10 ? [60, 15] : [1440, 180]);
    }
    if (i.follow && i.follow >= cut && i.follow >= new Date(now + 198e5).toISOString().slice(0, 10)) add("fu-" + i.id, "Follow up: " + i.company, i.role, i.follow, []);
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
