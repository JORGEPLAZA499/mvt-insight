// Integración real contra la base de datos (entorno sandbox, cuenta fixture
// sintética). Revolut se simula interceptando fetch: no hay cobros reales.
// Ejecutar con: RUN_DB_TESTS=1 bunx vitest run src/test/revolut-webhook.integration.test.ts
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hmacSha256Hex, newOpaqueReference } from "@/lib/revolut-core";

const RUN = process.env.RUN_DB_TESTS === "1";
const FIXTURE = "00000000-0000-4000-a000-0000000098aa"; // cuenta sintética autorizada (no es usuario real)
const NOT_FIXTURE = "00000000-0000-4000-a000-0000000098bb";
const SECRET = "sandbox_whsec_fixture_only";

type Remote = Record<string, unknown>;
const remotes = new Map<string, Remote>();
const realFetch = globalThis.fetch;

async function call(env: string, body: object, opts: { secret?: string; ts?: number } = {}) {
  const { handleRevolutWebhook } = await import("@/lib/revolut-webhook.server");
  const raw = JSON.stringify(body);
  const ts = String(opts.ts ?? Date.now());
  const sig = "v1=" + (await hmacSha256Hex(opts.secret ?? SECRET, `v1.${ts}.${raw}`));
  const req = new Request(`https://x.test/api/public/payments/revolut-webhook?env=${env}`, {
    method: "POST", body: raw,
    headers: { "revolut-request-timestamp": ts, "revolut-signature": sig, "content-type": "application/json" },
  });
  return handleRevolutWebhook(req);
}

describe.skipIf(!RUN)("webhook Revolut con base de datos real (sandbox)", () => {
  let db: any;
  const orders: Record<string, { id: string; ref: string; rid: string }> = {};

  async function makeOrder(name: string, account: string, remote: (o: { rid: string; ref: string }) => Remote) {
    const ref = newOpaqueReference();
    const rid = `test-${crypto.randomUUID()}`;
    const { data, error } = await db.from("revolut_orders").insert({
      account_id: account, environment: "sandbox", reference: ref, revolut_order_id: rid,
      credits: 98, amount_minor: 9800, currency: "EUR", status: "pending",
    }).select("id").single();
    if (error) throw error;
    orders[name] = { id: data.id, ref, rid };
    remotes.set(rid, remote({ rid, ref }));
  }
  const completed = ({ rid, ref }: { rid: string; ref: string }) => ({
    id: rid, state: "completed", amount: 9800, currency: "EUR", outstanding_amount: 0, merchant_order_data: { reference: ref },
  });
  const balance = async () =>
    (await db.from("revolut_sandbox_credits").select("credits").eq("account_id", FIXTURE).maybeSingle()).data?.credits ?? 0;
  const order = async (n: string) => (await db.from("revolut_orders").select("status, credited_at").eq("id", orders[n].id).single()).data;

  beforeAll(async () => {
    process.env.REVOLUT_SANDBOX_API_KEY = "sk_sandbox_fixture_only";
    process.env.REVOLUT_SANDBOX_WEBHOOK_SECRET = SECRET;
    process.env.REVOLUT_LIVE_API_KEY = "sk_live_fixture_only";
    process.env.REVOLUT_LIVE_WEBHOOK_SECRET = "live_secret_fixture_only";
    vi.stubGlobal("fetch", async (input: any, init?: any) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://sandbox-merchant.revolut.com/api/orders/")) {
        const r = remotes.get(decodeURIComponent(url.split("/").pop() ?? ""));
        return new Response(JSON.stringify(r ?? {}), { status: r ? 200 : 404 });
      }
      if (url.includes("merchant.revolut.com")) throw new Error("unexpected Revolut call " + url);
      return realFetch(input, init);
    });
    ({ supabaseAdmin: db } = await import("@/integrations/supabase/client.server"));
    await db.from("payment_test_accounts").upsert({ account_id: FIXTURE, note: "fixture sintético Revolut sandbox (tests)" });
    await makeOrder("good", FIXTURE, completed);
    await makeOrder("amount", FIXTURE, (o) => ({ ...completed(o), amount: 100 }));
    await makeOrder("currency", FIXTURE, (o) => ({ ...completed(o), currency: "GBP" }));
    await makeOrder("outstanding", FIXTURE, (o) => ({ ...completed(o), outstanding_amount: 9800 }));
    await makeOrder("cancel", FIXTURE, (o) => ({ ...completed(o), state: "cancelled" }));
    await makeOrder("failed", FIXTURE, (o) => ({ ...completed(o), state: "failed" }));
    await makeOrder("notfixture", NOT_FIXTURE, completed);
  }, 60_000);

  afterAll(() => { vi.unstubAllGlobals(); });

  it("abona exactamente una vez con concurrencia y reintentos", async () => {
    const before = await balance();
    const ev = { event: "ORDER_COMPLETED", order_id: orders.good.rid };
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => call("sandbox", ev, { ts: now + i })));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const replay = await Promise.all([call("sandbox", ev, { ts: now }), call("sandbox", ev, { ts: now + 10 })]);
    expect(replay.every((r) => r.status === 200)).toBe(true);
    expect((await balance()) - before).toBe(98);
    expect((await order("good"))?.credited_at).not.toBeNull();
  }, 60_000);

  it("firma de otro entorno, firma inválida o timestamp viejo: 401 y sin abono", async () => {
    const ev = { event: "ORDER_COMPLETED", order_id: orders.amount.rid };
    expect((await call("sandbox", ev, { secret: "live_secret_fixture_only" })).status).toBe(401);
    expect((await call("sandbox", ev, { ts: Date.now() - 10 * 60_000 })).status).toBe(401);
  });

  it("pedido sandbox enviado al endpoint live se ignora", async () => {
    const before = await balance();
    const r = await call("live", { event: "ORDER_COMPLETED", order_id: orders.amount.rid }, { secret: "live_secret_fixture_only" });
    expect(r.status).toBe(200);
    expect(await balance()).toBe(before);
  });

  it("pedidos de otras tiendas del mismo merchant se ignoran", async () => {
    const before = await balance();
    const r = await call("sandbox", { event: "ORDER_COMPLETED", order_id: "other-store-order" });
    expect(r.status).toBe(200);
    expect(await balance()).toBe(before);
  });

  it("importe, moneda o saldo pendiente distintos: no abona", async () => {
    const before = await balance();
    for (const n of ["amount", "currency", "outstanding"]) {
      expect((await call("sandbox", { event: "ORDER_COMPLETED", order_id: orders[n].rid })).status).toBe(200);
      const o = await order(n);
      expect(o?.status).toBe("error");
      expect(o?.credited_at).toBeNull();
    }
    expect(await balance()).toBe(before);
  }, 60_000);

  it("cancelado y rechazado: no abona", async () => {
    const before = await balance();
    await call("sandbox", { event: "ORDER_CANCELLED", order_id: orders.cancel.rid });
    await call("sandbox", { event: "ORDER_FAILED", order_id: orders.failed.rid });
    expect((await order("cancel"))?.status).toBe("cancelled");
    expect((await order("failed"))?.status).toBe("failed");
    expect(await balance()).toBe(before);
  });

  it("sandbox nunca abona a cuentas no autorizadas", async () => {
    const r = await call("sandbox", { event: "ORDER_COMPLETED", order_id: orders.notfixture.rid });
    expect(r.status).toBe(500);
    expect((await order("notfixture"))?.credited_at).toBeNull();
    const { data } = await db.from("revolut_sandbox_credits").select("credits").eq("account_id", NOT_FIXTURE).maybeSingle();
    expect(data).toBeNull();
  });
});
