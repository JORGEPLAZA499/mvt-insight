import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from '@tanstack/react-start/server';
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { billingSchema, type InvoiceBilling } from './invoice-billing';
import { purchaseTaxQuoteForCheckout } from './purchase-tax.server';

const ANALYSIS_COST = 98;

export const createPlisioInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { credits: number; billing: InvoiceBilling; quoteId: string; origin: string }) =>
    z
      .object({
        billing: billingSchema,
        quoteId: z.string().uuid(),
        origin: z.string().url().max(256),
        credits: z
          .number()
          .int()
          .min(ANALYSIS_COST)
          .max(ANALYSIS_COST * 10)
          .refine((v) => v % ANALYSIS_COST === 0, "credits must be a multiple of 98"),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    if (getRequestHeader('origin') !== data.origin) throw new Error('checkout_unavailable');
    const apiKey = process.env.PLISIO_API_KEY;
    if (!apiKey) throw new Error("PLISIO_API_KEY no configurada");
    const quote = await purchaseTaxQuoteForCheckout(context.userId, data.quoteId, 'plisio', 'live', data.credits, data.billing);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const credits = data.credits;
    const amountMinor = quote.decision.totalMinor;
    const amountEur = amountMinor / 100;
    const analyses = credits / ANALYSIS_COST;
    const orderNumber = crypto.randomUUID();

    const { error: reservationError } = await supabaseAdmin.rpc("reserve_spy_billing",{p_gateway:"plisio",p_reference:orderNumber,p_billing:data.billing});
    if (reservationError) throw new Error("invoice_details_unavailable");

    // Origin for callbacks/success
    const origin = "https://spyware.rpjsoftware.com";

    const params = new URLSearchParams({
      source_currency: "EUR",
      source_amount: amountEur.toFixed(2),
      order_number: orderNumber,
      order_name: `Créditos análisis forense (x${analyses})`,
      callback_url: `${origin}/api/public/payments/plisio-webhook?json=true`,
      success_callback_url: `${origin}/dashboard?checkout=success`,
      cancel_url: `${origin}/dashboard?checkout=cancel`,
      api_key: apiKey,
    });


    const resp = await fetch(`https://api.plisio.net/api/v1/invoices/new?${params.toString()}`, {
      method: "GET",
    });
    const json = (await resp.json()) as {
      status: string;
      data?: { invoice_url?: string; txn_id?: string; id?: string };
      message?: string;
    };
    if (json.status !== "success" || !json.data?.invoice_url) {
      console.error("[plisio] create invoice failed", json);
      throw new Error(json.message || "No se pudo crear la factura de Plisio");
    }

    // Pre-record invoice
    const { error: insErr } = await supabaseAdmin.from("plisio_invoices").insert({
      account_id: context.userId,
      order_number: orderNumber,
      invoice_id: json.data.txn_id ?? json.data.id ?? null,
      credits,
      amount_eur: amountEur,
      status: "pending",
      tax_quote_id: quote.id,
      tax_decision: quote.decision,
    });
    if (insErr) {
      console.error("[plisio] insert pending failed", insErr);
      throw new Error("checkout_unavailable");
    }

    return { invoice_url: json.data.invoice_url };
  });
