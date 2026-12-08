// one set of tools used by the on-site AI chat AND by Claude / ChatGPT (MCP)
import { listItems, saveItem, findApp, brief, uid, today, listResumes, getProfile } from "./store.js";
import { STATUSES } from "./consolidate.js";
import { stats } from "./stats.js";
import { people } from "./people.js";

const S = { type: "string" };
export const TOOLS = [
  { name: "list_applications", description: "List the user's job applications (newest first). Optional filters: status (applied|assessment|call|interview|offer|rejected|ghosted), query (matches company/role/platform), limit.", inputSchema: { type: "object", properties: { status: S, query: S, limit: { type: "number" } } } },
  { name: "get_application", description: "Full details of one application (JD, what they wrote, notes, timeline). Find by id or company (+ role).", inputSchema: { type: "object", properties: { id: S, company: S, role: S } } },
  { name: "add_application", description: "Log a new application the user made (e.g. a cold email they just sent, or a job they applied to). Use today's date unless told otherwise.", inputSchema: { type: "object", required: ["company"], properties: { company: S, role: S, platform: { type: "string", description: "LinkedIn, Internshala, Naukri, Cold email, Company site..." }, location: S, applied: { type: "string", description: "YYYY-MM-DD" }, status: S, url: S, jd: S, wrote: { type: "string", description: "what the user wrote / sent when applying" }, contact: { type: "string", description: "recruiter name or email" }, notes: S, resume: { type: "string", description: "name of the resume used" } } } },
  { name: "update_application", description: "Update an application: status, follow-up date, contact, resume used, or append a note. Find by id or company (+ role).", inputSchema: { type: "object", properties: { id: S, company: S, role: S, status: S, follow: { type: "string", description: "YYYY-MM-DD" }, contact: S, resume: S, note: { type: "string", description: "text to append to notes" } } } },
  { name: "log_activity", description: "Add a moment to an application's timeline, e.g. 'sent follow-up email', 'had HR call', with optional text of what was sent.", inputSchema: { type: "object", required: ["title"], properties: { id: S, company: S, role: S, title: S, text: S } } },
  { name: "followups_due", description: "Applications whose follow-up date is today or earlier and are still active.", inputSchema: { type: "object", properties: {} } },
  { name: "upcoming", description: "Upcoming assessment deadlines, calls and interviews with dates.", inputSchema: { type: "object", properties: {} } },
  { name: "list_resumes", description: "The user's resumes (e.g. design / marketing versions) with share links.", inputSchema: { type: "object", properties: {} } },
  { name: "list_contacts", description: "Recruiters and people the user has dealt with (name, email, which companies, last contact). Use to answer 'who did I talk to at X?' or to address an email.", inputSchema: { type: "object", properties: { query: S } } },
  { name: "weekly_stats", description: "Numbers for the user's week: applications sent, replies, calls, response rate, streak, best platform, ghosted count.", inputSchema: { type: "object", properties: {} } },
  { name: "get_profile", description: "The user's profile: name, target roles, about, links, preferred tone, resume text. Use it to write cold emails and follow-ups in their voice.", inputSchema: { type: "object", properties: {} } },
];

const str = (v, n) => (v == null ? "" : String(v)).slice(0, n);
const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");
const active = i => ["applied", "assessment", "call", "interview"].includes(i.status);

export async function runTool(env, user, name, args = {}, origin = "") {
  const items = await listItems(env, user.id);
  const now = Date.now();
  switch (name) {
    case "list_applications": {
      let L = items;
      if (args.status && STATUSES.includes(args.status)) L = L.filter(i => i.status === args.status);
      if (args.query) { const q = String(args.query).toLowerCase(); L = L.filter(i => [i.company, i.role, i.platform].join(" ").toLowerCase().includes(q)); }
      L = L.sort((a, b) => (b.applied || "").localeCompare(a.applied || ""));
      return { count: L.length, applications: L.slice(0, Math.min(Number(args.limit) || 60, 200)).map(brief) };
    }
    case "get_application": {
      const i = findApp(items, args); if (!i) return { error: "not found" };
      return { ...brief(i), location: i.location, url: i.url, summary: i.summary, talking_points: i.points, jd: str(i.jd, 4000), what_they_wrote: i.wrote, notes: i.notes, timeline: (i.events || []).map(e => ({ date: new Date(e.t).toISOString().slice(0, 16), what: e.title, due: e.due || undefined, from: e.src })) };
    }
    case "add_application": {
      if (!args.company) return { error: "company is required" };
      const dup = findApp(items, args);
      if (dup && (!args.role || dup.role.toLowerCase() === String(args.role).toLowerCase())) return { note: "already tracked, not duplicated", ...brief(dup) };
      const st = STATUSES.includes(args.status) ? args.status : "applied";
      const rec = { id: uid(), company: str(args.company, 120), role: str(args.role, 160) || "role", platform: str(args.platform, 40), location: str(args.location, 120), applied: date(args.applied) || today(), status: st, follow: "", followAuto: true, contact: str(args.contact, 160), summary: "", points: [], wrote: str(args.wrote, 4000), notes: str(args.notes, 2000), jd: str(args.jd, 12000), url: /^https:\/\//.test(args.url || "") ? str(args.url, 500) : "", resumeName: str(args.resume, 80), created: now, updated: now, source: "ai",
        events: [{ id: "a" + uid(), t: now, type: "applied", kind: "applied", title: "logged by AI" + (args.platform ? " · " + str(args.platform, 40) : ""), text: str(args.wrote, 600) || undefined, src: "ai" }] };
      await saveItem(env, user.id, rec);
      return { ok: true, added: brief(rec) };
    }
    case "update_application": {
      const i = findApp(items, args); if (!i) return { error: "not found" };
      const ch = [];
      i.events = i.events || [];
      if (args.status && STATUSES.includes(args.status) && args.status !== i.status) { i.events.push({ id: "s" + uid(), t: now, type: "status", kind: args.status, title: "moved to " + args.status, src: "ai" }); i.status = args.status; ch.push("status → " + args.status); }
      if (date(args.follow)) { i.follow = args.follow; i.followAuto = false; ch.push("follow-up → " + args.follow); }
      if (args.contact) { i.contact = str(args.contact, 160); ch.push("contact"); }
      if (args.resume) { i.resumeName = str(args.resume, 80); ch.push("resume → " + i.resumeName); }
      if (args.note) { i.notes = ((i.notes ? i.notes + "\n" : "") + str(args.note, 1500)).slice(-4000); i.events.push({ id: "n" + uid(), t: now, type: "note", title: "note added", text: str(args.note, 600), src: "ai" }); ch.push("note"); }
      if (!ch.length) return { note: "nothing to change", ...brief(i) };
      await saveItem(env, user.id, i);
      return { ok: true, changed: ch, application: brief(i) };
    }
    case "log_activity": {
      const i = findApp(items, args); if (!i) return { error: "not found. add_application first" };
      i.events = [...(i.events || []), { id: "l" + uid(), t: now, type: "wrote", title: str(args.title, 140), text: str(args.text, 2000) || undefined, src: "ai" }];
      if (/follow/i.test(args.title || "")) { const f = new Date(now + 7 * 864e5 + 198e5).toISOString().slice(0, 10); i.follow = f; i.followAuto = false; }
      await saveItem(env, user.id, i);
      return { ok: true, application: brief(i) };
    }
    case "followups_due": return { due: items.filter(i => active(i) && i.follow && i.follow <= today()).map(brief) };
    case "upcoming": {
      const L = [];
      items.filter(active).forEach(i => (i.events || []).forEach(e => { if (e.due && e.due >= today()) L.push({ company: i.company, role: i.role, what: e.kind, due: e.due, detail: e.title, link: e.meet || undefined }); }));
      return { upcoming: L.sort((a, b) => a.due.localeCompare(b.due)) };
    }
    case "list_resumes": return { resumes: (await listResumes(env, user.id, origin)).map(r => ({ name: r.name, tag: r.tag, default: r.isDefault, share_link: r.shareUrl })) };
    case "list_contacts": {
      let P = people(items); if (args.query) { const q = String(args.query).toLowerCase(); P = P.filter(p => (p.name + " " + p.email + " " + p.apps.map(a => a.company).join(" ")).toLowerCase().includes(q)); }
      return { people: P.slice(0, 40).map(p => ({ name: p.name, email: p.email || undefined, phone: p.phone || undefined, companies: p.apps.map(a => a.company + " (" + a.role + ", " + a.status + ")"), last_contact: p.last ? new Date(p.last).toISOString().slice(0, 10) : "" })) };
    }
    case "weekly_stats": return stats(items);
    case "get_profile": return await getProfile(env, user.id);
    default: return { error: "unknown tool" };
  }
}
