import { type RevolutEnv, type StoredOrder, evaluateRemoteOrder, sha256Hex, verifyRevolutSignature } from "./revolut-core";
import { revolutKeys, revolutRequest } from "./revolut.server";

export async function handleRevolutWebhook(request: Request): Promise<Response> {
  const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status });
  const envParam = new URL(request.url).searchParams.get("env");
  if (envParam !== "sandbox" && envParam !== "live") return json(400, { error: "bad_request" });
  const env: RevolutEnv = envParam;
  const { apiKey, webhookSecret } = revolutKeys(env);
  if (!apiKey || !webhookSecret) return json(503, { error: "not_configured" });

  const rawBody = await request.text();
  const ts = request.headers.get("revolut-request-timestamp");
  const sig = request.headers.get("revolut-signature");
  const check = await verifyRevolutSignature({ rawBody, timestampHeader: ts, signatureHeader: sig, secret: webhookSecret, nowMs: Date.now() });
  if (!check.ok) {
    console.warn("[revolut-webhook] rejected", env, check.reason);
    return json(401, { error: "invalid_signature" });
  }

  let payload: { event?: unknown; order_id?: unknown };
  try { payload = JSON.parse(rawBody); } catch { return json(400, { error: "bad_payload" }); }
  const orderId = typeof payload.order_id === "string" ? payload.order_id : "";
  if (!orderId) return json(200, { received: true });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const digest = await sha256Hex(`${env}|${ts}|${sig}`);
  const { data: seen } = await supabaseAdmin.from("revolut_webhook_events").select("digest").eq("digest", digest).maybeSingle();
  if (seen) return json(200, { received: true });

  // Solo pedidos creados por ESTE proyecto y entorno; otras tiendas del mismo merchant se ignoran.
  const { data: stored } = await supabaseAdmin.from("revolut_orders")
    .select("id, reference, revolut_order_id, environment, amount_minor, currency, credited_at")
    .eq("environment", env).eq("revolut_order_id", orderId).maybeSingle();
  if (!stored) return json(200, { received: true });

  const remote = await revolutRequest(env, `/orders/${encodeURIComponent(orderId)}`);
  if (!remote.ok) {
    console.error("[revolut-webhook] order fetch failed", env, remote.status);
    return json(502, { error: "upstream" }); // Revolut reintenta
  }
  const r = remote.json as { amount?: number; currency?: string };
  const verdict = evaluateRemoteOrder(stored as StoredOrder, r);
  const now = new Date().toISOString();

  if (verdict.action === "credit") {
    const { data: result, error } = await supabaseAdmin.rpc("revolut_apply_completed_order", {
      _order_id: stored.id, _amount_minor: r.amount as number, _currency: r.currency as string,
    });
    if (error) {
      console.error("[revolut-webhook] credit failed", stored.reference, error.message);
      return json(500, { error: "processing" });
    }
    console.log("[revolut-webhook]", env, stored.reference, result);
  } else if (verdict.action === "mark") {
    await supabaseAdmin.from("revolut_orders").update({ status: verdict.status, updated_at: now })
      .eq("id", stored.id).is("credited_at", null);
  } else {
    console.error("[revolut-webhook] verification failed", stored.reference, verdict.reason);
    await supabaseAdmin.from("revolut_orders").update({ status: "error", updated_at: now })
      .eq("id", stored.id).is("credited_at", null);
  }

  await supabaseAdmin.from("revolut_webhook_events").insert({
    digest, environment: env, event: typeof payload.event === "string" ? payload.event : null, revolut_order_id: orderId,
  });
  return json(200, { received: true });
}
