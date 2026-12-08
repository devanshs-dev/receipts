// AES-GCM encryption for the stored Gmail refresh token.
// Key is derived from the GOOGLE_CLIENT_SECRET secret, so no extra secret is needed.
async function key(env) {
  const raw = new TextEncoder().encode((env.GOOGLE_CLIENT_SECRET || "") + "|receipts-gmail-token");
  const hash = await crypto.subtle.digest("SHA-256", raw);
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = u8 => btoa(String.fromCharCode(...u8));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), new TextEncoder().encode(text)));
  return b64(iv) + "." + b64(ct);
}
export async function decrypt(env, blob) {
  const [i, c] = blob.split(".");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(i) }, await key(env), unb64(c));
  return new TextDecoder().decode(pt);
}
