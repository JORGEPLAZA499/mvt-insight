import { assertEquals } from "jsr:@std/assert@1";
import { attemptDelivery, classifyError, sendKey } from "./send-policy.ts";

const apiError = (status: number, code: string | null) => Object.assign(new Error("Email API error: " + status), { status, code });
function rotator(start: number, id: string) {
  const calls: number[] = [];
  let gen = start;
  return { calls, rotate: async (expected: number) => {
    calls.push(expected);
    if (expected !== gen) return null;
    gen += 1; return { generation: gen, key: sendKey(id, gen) };
  } };
}

Deno.test("terminal 409 run_failed rotates the key once and the new key succeeds", async () => {
  const id = "job-1"; const keys: string[] = []; const r = rotator(0, id);
  const out = await attemptDelivery({ id, send_generation: 0 }, async (key) => {
    keys.push(key);
    if (keys.length === 1) throw apiError(409, "run_failed");
    return { message_id: "msg-1" };
  }, r.rotate);
  assertEquals(keys, ["rpj-invoice-job-1", "rpj-invoice-job-1-g1"]);
  assertEquals(r.calls, [0]);
  assertEquals(out, { status: "accepted", key: "rpj-invoice-job-1-g1", generation: 1, providerId: "msg-1" });
});

Deno.test("timeout keeps the same key and does not rotate", async () => {
  const id = "job-2"; const keys: string[] = []; const r = rotator(3, id);
  const out = await attemptDelivery({ id, send_generation: 3, send_key: sendKey(id, 3) }, (key) => {
    keys.push(key); return new Promise(() => {});
  }, r.rotate, 20);
  assertEquals(keys, ["rpj-invoice-job-2-g3"]);
  assertEquals(r.calls, []);
  assertEquals(out, { status: "retry", key: "rpj-invoice-job-2-g3", generation: 3, reason: "timeout", rotated: false });
});

Deno.test("ambiguous errors (5xx, 429, network) keep the same key", () => {
  assertEquals(classifyError(apiError(500, null)).terminal, false);
  assertEquals(classifyError(apiError(429, "rate_limited")).terminal, false);
  assertEquals(classifyError(apiError(409, "in_progress")).terminal, false);
  assertEquals(classifyError(new TypeError("fetch failed")).terminal, false);
});

Deno.test("unambiguous pre-acceptance 403 rotates but waits for the scheduled retry", async () => {
  const id = "job-3"; const keys: string[] = []; const r = rotator(0, id);
  const out = await attemptDelivery({ id, send_generation: 0 }, async (key) => {
    keys.push(key); throw apiError(403, "domain_not_verified");
  }, r.rotate);
  assertEquals(keys.length, 1);
  assertEquals(out, { status: "retry", key: "rpj-invoice-job-3-g1", generation: 1, reason: "403_domain_not_verified", rotated: true });
});

Deno.test("concurrent rotation loses the race and sends nothing more", async () => {
  const id = "job-4"; const keys: string[] = [];
  const out = await attemptDelivery({ id, send_generation: 0 }, async (key) => {
    keys.push(key); throw apiError(409, "run_failed");
  }, async () => null);
  assertEquals(keys.length, 1);
  assertEquals(out.status, "retry");
  assertEquals(out.key, "rpj-invoice-job-4");
});
