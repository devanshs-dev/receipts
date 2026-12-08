// Remote MCP server (Streamable HTTP, stateless JSON responses).
// Add https://<site>/mcp/<token> as a custom connector in Claude or ChatGPT.
import { sha256 } from "../../lib/auth.js";
import { ensure } from "../../lib/store.js";
import { TOOLS, runTool } from "../../lib/tools.js";

const H = { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, mcp-protocol-version, mcp-session-id, authorization", "access-control-allow-methods": "POST, GET, OPTIONS" };
const out = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const INSTR = "receipts. is the user's job-application tracker. Whenever the user applies, sends a cold email, gets a reply, or schedules an interview while talking to you, log it here (add_application / log_activity / update_application) so their tracker stays current. Before writing outreach, call get_profile and list_resumes. Check list_applications before adding, to avoid duplicates.";

async function user(env, token) {
  if (!/^[a-f0-9]{48}$/.test(token || "")) return null;
  await ensure(env);
  const h = await sha256(token);
  const row = await env.DB.prepare("SELECT t.user_id AS id, u.name, u.email FROM ai_tokens t JOIN users u ON u.id = t.user_id WHERE t.id = ?").bind(h).first();
  if (row) await env.DB.prepare("UPDATE ai_tokens SET last_used = ? WHERE id = ?").bind(Date.now(), h).run();
  return row;
}
async function handle(env, u, m, origin) {
  const id = m.id;
  if (id === undefined || id === null) return null; // notification
  const ok = result => ({ jsonrpc: "2.0", id, result });
  switch (m.method) {
    case "initialize": return ok({ protocolVersion: (m.params && m.params.protocolVersion) || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "receipts", title: "receipts. job tracker", version: "1.0.0" }, instructions: INSTR });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      const name = m.params && m.params.name;
      if (!TOOLS.some(t => t.name === name)) return { jsonrpc: "2.0", id, error: { code: -32602, message: "unknown tool" } };
      try { const r = await runTool(env, u, name, (m.params && m.params.arguments) || {}, origin); return ok({ content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r, isError: !!r.error }); }
      catch (e) { return ok({ content: [{ type: "text", text: "tool failed" }], isError: true }); }
    }
    case "resources/list": return ok({ resources: [] });
    case "prompts/list": return ok({ prompts: [] });
    default: return { jsonrpc: "2.0", id, error: { code: -32601, message: "method not found" } };
  }
}
export async function onRequest({ request, env, params }) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  if (request.method !== "POST") return new Response("receipts. MCP endpoint. Add this URL as a custom connector in Claude or ChatGPT.", { status: request.method === "GET" ? 405 : 405, headers: { ...H, "content-type": "text/plain", allow: "POST, OPTIONS" } });
  const u = await user(env, params.token);
  if (!u) return out({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "this connector link was revoked or is wrong. make a new one on receipts." } }, 401);
  let body; try { body = await request.json(); } catch { return out({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }, 400); }
  const origin = new URL(request.url).origin;
  if (Array.isArray(body)) { const res = (await Promise.all(body.map(m => handle(env, u, m, origin)))).filter(Boolean); return res.length ? out(res) : new Response(null, { status: 202, headers: H }); }
  const r = await handle(env, u, body, origin);
  return r ? out(r) : new Response(null, { status: 202, headers: H });
}
