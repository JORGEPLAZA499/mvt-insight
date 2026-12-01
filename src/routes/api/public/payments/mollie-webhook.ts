import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/payments/mollie-webhook')({
  server: { handlers: { POST: async ({ request }) => {
    try {
      const { handleMollieWebhook } = await import('@/lib/mollie.server');
      return await handleMollieWebhook(request);
    } catch { return new Response('Retry', { status: 503 }); }
  } } },
});
