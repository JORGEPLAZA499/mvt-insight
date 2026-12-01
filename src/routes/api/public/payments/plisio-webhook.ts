import { createFileRoute } from "@tanstack/react-router";
import { createHmac } from "crypto";

function verifyPlisioHash(payload: Record<string, unknown>, apiKey: string): boolean {
  const { verify_hash, ...rest } = payload as { verify_hash?: string } & Record<string, unknown>;
  if (!verify_hash || typeof verify_hash !== "string") return false;

  // Plisio: ksort + serialize then HMAC-SHA1 with API key.
  // Since we don't have PHP serialize, Plisio docs allow JSON sorted serialization
  // for JSON callbacks (?json=true). We replicate by sorting keys and JSON.stringify.
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(rest).sort()) {
    sorted[k] = (rest as Record<string, unknown>)[k];
  }
  const serialized = JSON.stringify(sorted);
  const expected = createHmac("sha1", apiKey).update(serialized).digest("hex");
  return expected === verify_hash;
}

async function handleCompleted(payload: Record<string, unknown>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const orderNumber = String(payload.order_number ?? "");
  const transactionId=String(payload.txn_id ?? "");
  if (!orderNumber || !transactionId) throw new Error("Missing transaction");
  const {error}=await supabaseAdmin.rpc("complete_spy_plisio",{p_reference:orderNumber,p_id:transactionId});
  if(error) throw new Error("Settlement pending");
}

export const Route = createFileRoute("/api/public/payments/plisio-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.PLISIO_API_KEY;
        if (!apiKey) {
          console.error("[plisio-webhook] missing PLISIO_API_KEY");
          return new Response("Server misconfigured", { status: 500 });
        }
        let payload: Record<string, unknown>;
        try {
          payload = (await request.json()) as Record<string, unknown>;
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        if (!verifyPlisioHash(payload, apiKey)) {
          console.error("[plisio-webhook] invalid verify_hash", { order: payload.order_number });
          return new Response("Invalid signature", { status: 401 });
        }

        const status = String(payload.status ?? "");
        try {
          if (status === "completed") {
            await handleCompleted(payload);
          } else {
            console.log("[plisio-webhook] ignored status", status, payload.order_number);
          }
          return Response.json({ status: "success" });
        } catch (e) {
          console.error("[plisio-webhook] error", e);
          return new Response("Webhook error", { status: 500 });
        }
      },
    },
  },
});
