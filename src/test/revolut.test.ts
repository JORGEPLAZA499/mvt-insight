import { describe, expect, it } from "vitest";
import {
  evaluateRemoteOrder, hmacSha256Hex, isValidCreditPackage, newOpaqueReference, isOwnReference,
  priceMinorForCredits, resolveCardMode, safeReturnOrigin, verifyRevolutSignature, type StoredOrder,
} from "@/lib/revolut-core";

const SECRET = "wsk_test_fixture";
const body = '{"event":"ORDER_COMPLETED","order_id":"ord-1"}';
async function sign(ts: string, b = body, secret = SECRET) {
  return "v1=" + (await hmacSha256Hex(secret, `v1.${ts}.${b}`));
}

describe("paquetes y precio", () => {
  it("acepta solo 1–10 análisis de 98 créditos", () => {
    expect([98, 196, 980].every(isValidCreditPackage)).toBe(true);
    expect([0, 97, 99, 100, 1078, 98.5, -98].some(isValidCreditPackage)).toBe(false);
  });
  it("1 crédito = 1,00 € (98 créditos = 98,00 €, igual que Stripe credits_98)", () => {
    expect(priceMinorForCredits(98)).toBe(9800);
    expect(priceMinorForCredits(980)).toBe(98000);
    expect(() => priceMinorForCredits(100)).toThrow();
  });
  it("referencia opaca sin datos del usuario", () => {
    const r = newOpaqueReference();
    expect(isOwnReference(r)).toBe(true);
    expect(isOwnReference("order-of-other-store")).toBe(false);
  });
});

describe("modo de cobro con tarjeta", () => {
  const keys = { liveKey: "k", liveWebhookSecret: "w", sandboxKey: "k", sandboxWebhookSecret: "w" };
  it("sin gate se conserva Stripe para usuarios reales", () => {
    expect(resolveCardMode({ ...keys, isTestAccount: false })).toBe("stripe");
  });
  it("sandbox solo para cuentas de prueba autorizadas", () => {
    expect(resolveCardMode({ ...keys, isTestAccount: true })).toBe("revolut_sandbox");
    expect(resolveCardMode({ isTestAccount: true })).toBe("stripe");
  });
  it("gate activo: solo Revolut live, sin fallback si falta configuración", () => {
    expect(resolveCardMode({ ...keys, liveGate: "true", isTestAccount: false })).toBe("revolut_live");
    expect(resolveCardMode({ ...keys, liveKey: "", liveGate: "true", isTestAccount: false })).toBe("unavailable");
  });
});

describe("firma del webhook", () => {
  const now = 1_780_000_000_000;
  it("acepta firma válida (incluida rotación con varias firmas)", async () => {
    const ts = String(now);
    expect((await verifyRevolutSignature({ rawBody: body, timestampHeader: ts, signatureHeader: await sign(ts), secret: SECRET, nowMs: now })).ok).toBe(true);
    const multi = `v1=${"0".repeat(64)},${await sign(ts)}`;
    expect((await verifyRevolutSignature({ rawBody: body, timestampHeader: ts, signatureHeader: multi, secret: SECRET, nowMs: now })).ok).toBe(true);
  });
  it("rechaza cuerpo alterado, secreto de otro entorno y timestamp viejo", async () => {
    const ts = String(now);
    const s = await sign(ts);
    expect(await verifyRevolutSignature({ rawBody: body.replace("ord-1", "ord-2"), timestampHeader: ts, signatureHeader: s, secret: SECRET, nowMs: now })).toEqual({ ok: false, reason: "bad_signature" });
    expect(await verifyRevolutSignature({ rawBody: body, timestampHeader: ts, signatureHeader: s, secret: "live_secret", nowMs: now })).toEqual({ ok: false, reason: "bad_signature" });
    expect(await verifyRevolutSignature({ rawBody: body, timestampHeader: ts, signatureHeader: s, secret: SECRET, nowMs: now + 6 * 60_000 })).toEqual({ ok: false, reason: "stale" });
    expect((await verifyRevolutSignature({ rawBody: body, timestampHeader: null, signatureHeader: s, secret: SECRET, nowMs: now })).ok).toBe(false);
  });
});

describe("verificación del pedido reconsultado", () => {
  const stored: StoredOrder = { id: "x", reference: "spyfa_" + "a".repeat(32), revolut_order_id: "ord-1", environment: "sandbox", amount_minor: 9800, currency: "EUR", credited_at: null };
  const good = { id: "ord-1", state: "completed", amount: 9800, currency: "EUR", outstanding_amount: 0, merchant_order_data: { reference: stored.reference } };
  it("abona solo si todo coincide", () => {
    expect(evaluateRemoteOrder(stored, good)).toEqual({ action: "credit" });
  });
  it("rechaza importe, moneda, saldo pendiente, referencia o id distintos", () => {
    expect(evaluateRemoteOrder(stored, { ...good, amount: 100 }).action).toBe("reject");
    expect(evaluateRemoteOrder(stored, { ...good, currency: "GBP" }).action).toBe("reject");
    expect(evaluateRemoteOrder(stored, { ...good, outstanding_amount: 500 }).action).toBe("reject");
    expect(evaluateRemoteOrder(stored, { ...good, merchant_order_data: { reference: "otra" } }).action).toBe("reject");
    expect(evaluateRemoteOrder(stored, { ...good, id: "ord-9" }).action).toBe("reject");
  });
  it("cancelado, fallido o autorizado no abonan", () => {
    expect(evaluateRemoteOrder(stored, { ...good, state: "cancelled" })).toEqual({ action: "mark", status: "cancelled" });
    expect(evaluateRemoteOrder(stored, { ...good, state: "failed" })).toEqual({ action: "mark", status: "failed" });
    expect(evaluateRemoteOrder(stored, { ...good, state: "authorised" })).toEqual({ action: "mark", status: "pending" });
  });
});

describe("retorno solo a dominios propios", () => {
  it("permite los propios y bloquea el resto", () => {
    expect(safeReturnOrigin("https://spyware.rpjsoftware.com")).toBe("https://spyware.rpjsoftware.com");
    expect(safeReturnOrigin("https://evil.example")).toBe("https://spyware.rpjsoftware.com");
    expect(safeReturnOrigin("http://spyware.rpjsoftware.com")).toBe("https://spyware.rpjsoftware.com");
    expect(safeReturnOrigin(null)).toBe("https://spyware.rpjsoftware.com");
  });
});
