// Pure Revolut Merchant helpers (no imports): used by server code and tests.

export type RevolutEnv = "sandbox" | "live";
export type CardMode = "stripe" | "revolut_sandbox" | "revolut_live" | "unavailable";

export const REVOLUT_API_VERSION = "2026-10-06";
export const ANALYSIS_COST = 98;
export const EUR_PER_CREDIT_MINOR = 100; // 1 crédito = 1,00 € (igual que los precios Stripe credits_*)
export const WEBHOOK_TOLERANCE_MS = 5 * 60 * 1000;

export function revolutApiBase(env: RevolutEnv): string {
  return env === "live" ? "https://merchant.revolut.com/api" : "https://sandbox-merchant.revolut.com/api";
}

export function isValidCreditPackage(credits: unknown): credits is number {
  return (
    typeof credits === "number" && Number.isInteger(credits) &&
    credits >= ANALYSIS_COST && credits <= ANALYSIS_COST * 10 && credits % ANALYSIS_COST === 0
  );
}

export function priceMinorForCredits(credits: number): number {
  if (!isValidCreditPackage(credits)) throw new Error("invalid_package");
  return credits * EUR_PER_CREDIT_MINOR;
}

export function newOpaqueReference(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return "spyfa_" + Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function isOwnReference(ref: unknown): ref is string {
  return typeof ref === "string" && /^spyfa_[a-f0-9]{32}$/.test(ref);
}

export function resolveCardMode(o: {
  liveGate?: string; liveKey?: string; liveWebhookSecret?: string;
  sandboxKey?: string; sandboxWebhookSecret?: string; isTestAccount: boolean;
}): CardMode {
  if (o.liveGate === "true") {
    // Producción activada: solo Revolut live, sin fallback silencioso a Stripe.
    return o.liveKey && o.liveWebhookSecret ? "revolut_live" : "unavailable";
  }
  if (o.isTestAccount && o.sandboxKey && o.sandboxWebhookSecret) return "revolut_sandbox";
  return "stripe";
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

export async function sha256Hex(message: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message)));
}

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "stale" | "bad_signature" };

/** Revolut: payload_to_sign = "v1." + Revolut-Request-Timestamp + "." + raw body (HMAC-SHA256). */
export async function verifyRevolutSignature(p: {
  rawBody: string; timestampHeader: string | null; signatureHeader: string | null;
  secret: string; nowMs: number;
}): Promise<SignatureCheck> {
  if (!p.rawBody || !p.timestampHeader || !p.signatureHeader || !p.secret) return { ok: false, reason: "missing" };
  if (!/^\d{10,16}$/.test(p.timestampHeader)) return { ok: false, reason: "missing" };
  const ts = Number(p.timestampHeader);
  const tsMs = p.timestampHeader.length <= 10 ? ts * 1000 : ts;
  if (Math.abs(p.nowMs - tsMs) > WEBHOOK_TOLERANCE_MS) return { ok: false, reason: "stale" };
  const expected = await hmacSha256Hex(p.secret, `v1.${p.timestampHeader}.${p.rawBody}`);
  const provided = p.signatureHeader.split(",").map((s) => s.trim())
    .filter((s) => s.startsWith("v1=")).map((s) => s.slice(3).toLowerCase());
  return provided.some((s) => timingSafeEqualHex(s, expected)) ? { ok: true } : { ok: false, reason: "bad_signature" };
}

export type StoredOrder = {
  id: string; reference: string; revolut_order_id: string | null; environment: RevolutEnv;
  amount_minor: number; currency: string; credited_at: string | null;
};

export type RemoteVerdict =
  | { action: "credit" }
  | { action: "mark"; status: "cancelled" | "failed" | "pending" }
  | { action: "reject"; reason: string };

/** Decide using ONLY the order re-fetched from Revolut with the server key. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function evaluateRemoteOrder(stored: StoredOrder, remote: any): RemoteVerdict {
  if (!remote || typeof remote !== "object") return { action: "reject", reason: "no_remote" };
  if (!stored.revolut_order_id || remote.id !== stored.revolut_order_id) return { action: "reject", reason: "id_mismatch" };
  if (remote.merchant_order_data?.reference !== stored.reference) return { action: "reject", reason: "reference_mismatch" };
  const state = String(remote.state ?? "").toLowerCase();
  if (state === "cancelled") return { action: "mark", status: "cancelled" };
  if (state === "failed") return { action: "mark", status: "failed" };
  if (state !== "completed") return { action: "mark", status: "pending" };
  if (remote.amount !== stored.amount_minor) return { action: "reject", reason: "amount_mismatch" };
  if (String(remote.currency ?? "").toUpperCase() !== stored.currency.toUpperCase()) return { action: "reject", reason: "currency_mismatch" };
  if (remote.outstanding_amount !== 0) return { action: "reject", reason: "outstanding_not_zero" };
  return { action: "credit" };
}

const ALLOWED_RETURN_HOSTS = new Set([
  "spyware.rpjsoftware.com",
  "spyware-rpjsoftware-com.lovable.app",
  "id-preview--9a02aa66-84b2-4251-8832-d9d10e4c30cb.lovable.app",
  "project--9a02aa66-84b2-4251-8832-d9d10e4c30cb.lovable.app",
  "project--9a02aa66-84b2-4251-8832-d9d10e4c30cb-dev.lovable.app",
]);
export const DEFAULT_RETURN_ORIGIN = "https://spyware.rpjsoftware.com";

/** Return only to our own domains; anything else falls back to the primary domain. */
export function safeReturnOrigin(origin: string | null | undefined): string {
  try {
    if (!origin) return DEFAULT_RETURN_ORIGIN;
    const u = new URL(origin);
    if (u.protocol === "https:" && ALLOWED_RETURN_HOSTS.has(u.hostname)) return `https://${u.hostname}`;
  } catch { /* ignore */ }
  return DEFAULT_RETURN_ORIGIN;
}
