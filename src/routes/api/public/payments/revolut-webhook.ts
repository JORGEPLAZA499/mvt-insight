import { createFileRoute } from "@tanstack/react-router";

// Público por diseño: el emisor se autentica con la firma HMAC de Revolut.
export const Route = createFileRoute("/api/public/payments/revolut-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleRevolutWebhook } = await import("@/lib/revolut-webhook.server");
        try {
          return await handleRevolutWebhook(request);
        } catch (e) {
          console.error("[revolut-webhook] error", e instanceof Error ? e.message : "unknown");
          return Response.json({ error: "processing" }, { status: 500 });
        }
      },
    },
  },
});
