import { createFileRoute } from '@tanstack/react-router';
import { verifyWebhook } from '@/lib/stripe.server';
// Historical sessions only; no metadata-only credits and no new checkout creation.
export const Route = createFileRoute('/api/public/payments/webhook')({
  server: { handlers: { POST: async ({ request }) => {
    const environment = new URL(request.url).searchParams.get('env');
    if (environment !== 'sandbox' && environment !== 'live') return new Response('Bad request', { status: 400 });
    let event: Awaited<ReturnType<typeof verifyWebhook>>;
    try { event = await verifyWebhook(request, environment); }
    catch { return new Response('Invalid signature', { status: 400 }); }
    if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') return new Response('ok');
    try {
      const id: unknown = event.data.object?.id;
      if (typeof id !== 'string') return new Response('Bad request', { status: 400 });
      const { reconcileLegacyStripe } = await import('@/lib/legacy-stripe.server');
      await reconcileLegacyStripe(id, environment);
      return new Response('ok');
    } catch { return new Response('Retry', { status: 503 }); }
  } } },
});
