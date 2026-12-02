// Send-key policy for invoice e-mails. Pure module (no I/O) so it can be unit-tested.
// The provider binds an Idempotency-Key to the first outcome it records for it. A key is
// rotated only on a documented terminal rejection (409 run_failed) or an unambiguous
// pre-acceptance rejection (400/403/422 with a provider error code). Timeouts, network
// errors, 429/5xx and any other ambiguous result keep the same key so a send the
// provider may already have accepted can never be duplicated.

export class SendTimeoutError extends Error {
  constructor() { super("send_timeout"); this.name = "SendTimeoutError"; }
}

export function sendKey(jobId: string, generation: number): string {
  return generation === 0 ? "rpj-invoice-" + jobId : "rpj-invoice-" + jobId + "-g" + generation;
}

export type ErrorClass = { terminal: true; reason: string } | { terminal: false; reason: string };

export function classifyError(e: unknown): ErrorClass {
  const status = (e as { status?: unknown })?.status;
  const code = (e as { code?: unknown })?.code;
  if (e instanceof SendTimeoutError) return { terminal: false, reason: "timeout" };
  if (typeof status !== "number") return { terminal: false, reason: "ambiguous" };
  if (status === 409 && code === "run_failed") return { terminal: true, reason: "409_run_failed" };
  if ((status === 400 || status === 403 || status === 422) && typeof code === "string" && code)
    return { terminal: true, reason: status + "_" + code };
  return { terminal: false, reason: "mail_" + status + (typeof code === "string" && code ? "_" + code : "") };
}

export type SendResult = { sent?: boolean; message_id?: string; id?: string; reason?: string };
export type Rotate = (expectedGeneration: number, reason: string) => Promise<{ generation: number; key: string } | null>;

export type Attempt =
  | { status: "accepted"; key: string; generation: number; providerId: string }
  | { status: "suppressed"; key: string; generation: number; reason: string }
  | { status: "retry"; key: string; generation: number; reason: string; rotated: boolean };

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(new SendTimeoutError()), ms); })])
    .finally(() => clearTimeout(t));
}

export async function attemptDelivery(
  job: { id: string; send_generation?: number | null; send_key?: string | null },
  send: (key: string) => Promise<SendResult>,
  rotate: Rotate,
  timeoutMs = 20000,
): Promise<Attempt> {
  let generation = job.send_generation ?? 0;
  let key = job.send_key ?? sendKey(job.id, generation);
  let rotated = false;
  for (;;) {
    try {
      const result = await withTimeout(send(key), timeoutMs);
      if (result?.sent === false) return { status: "suppressed", key, generation, reason: result.reason ?? "not_sent" };
      return { status: "accepted", key, generation, providerId: result?.message_id ?? result?.id ?? key };
    } catch (e) {
      const c = classifyError(e);
      if (!c.terminal) return { status: "retry", key, generation, reason: c.reason, rotated };
      const next = await rotate(generation, c.reason);
      // Another worker rotated first or the job was already accepted: never send again here.
      if (!next) return { status: "retry", key, generation, reason: "rotation_conflict", rotated };
      generation = next.generation; key = next.key;
      // A 409 run_failed only means an earlier attempt on the old key failed; retry once now.
      // Other terminal rejections (e.g. domain_not_verified) wait for the scheduled retry.
      if (c.reason === "409_run_failed" && !rotated) { rotated = true; continue; }
      return { status: "retry", key, generation, reason: c.reason, rotated: true };
    }
  }
}
