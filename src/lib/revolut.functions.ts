import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ANALYSIS_COST, isOwnReference, isValidCreditPackage, newOpaqueReference,
  priceMinorForCredits, safeReturnOrigin, type RevolutEnv,
} from "./revolut-core";
import { cardModeFor, revolutRequest } from "./revolut.server";

async function isTestAccount(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("payment_test_accounts").select("account_id").eq("account_id", userId).maybeSingle();
  return !!data;
}

export const getCardCheckoutMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return { mode: cardModeFor(await isTestAccount(context.userId)) };
  });

export const createRevolutCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { credits: number }) =>
    z.object({ credits: z.number().int().refine(isValidCreditPackage, "invalid package") }).parse(input),
  )
  .handler(async ({ context, data }): Promise<{ checkout_url: string; reference: string } | { error: string }> => {
    const userId = context.userId;
    const mode = cardModeFor(await isTestAccount(userId));
    if (mode !== "revolut_live" && mode !== "revolut_sandbox") return { error: "card_unavailable" };
    const env: RevolutEnv = mode === "revolut_live" ? "live" : "sandbox";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const credits = data.credits;
    const amountMinor = priceMinorForCredits(credits);
    const reference = newOpaqueReference();

    const { data: row, error: insErr } = await supabaseAdmin.from("revolut_orders")
      .insert({ account_id: userId, environment: env, reference, credits, amount_minor: amountMinor, currency: "EUR", status: "creating" })
      .select("id").single();
    if (insErr || !row) {
      console.error("[revolut] order persist failed", insErr?.code);
      return { error: "order_persist_failed" };
    }

    const origin = safeReturnOrigin(getRequestHeader("origin") ?? null);
    // Nada del usuario, correo, ni datos de análisis: solo importe, moneda,
    // descripción genérica y referencia opaca.
    const res = await revolutRequest(env, "/orders", {
      method: "POST",
      body: {
        amount: amountMinor,
        currency: "EUR",
        description: `${credits / ANALYSIS_COST} x ${ANALYSIS_COST} créditos`,
        merchant_order_data: { reference },
        redirect_url: `${origin}/dashboard?checkout=revolut&ref=${reference}`,
      },
    });
    const order = res.json as { id?: string; checkout_url?: string; amount?: number; currency?: string } | null;
    const checkoutUrl = order?.checkout_url ?? "";
    let checkoutHost = "";
    try { checkoutHost = new URL(checkoutUrl).hostname; } catch { /* invalid */ }
    const officialHost = checkoutHost === "checkout.revolut.com" || checkoutHost.endsWith(".revolut.com");
    if (!res.ok || !order?.id || !officialHost || order.amount !== amountMinor || String(order.currency).toUpperCase() !== "EUR") {
      console.error("[revolut] create order failed", env, res.status);
      await supabaseAdmin.from("revolut_orders").update({ status: "error", updated_at: new Date().toISOString() }).eq("id", row.id);
      return { error: "provider_error" };
    }
    const { error: updErr } = await supabaseAdmin.from("revolut_orders")
      .update({ revolut_order_id: order.id, status: "pending", updated_at: new Date().toISOString() }).eq("id", row.id);
    if (updErr) {
      console.error("[revolut] order link failed", updErr.code);
      return { error: "order_persist_failed" };
    }
    return { checkout_url: checkoutUrl, reference };
  });

/** Read-only: owner reads own order through RLS. Never credits anything. */
export const getRevolutOrderStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { reference: string }) =>
    z.object({ reference: z.string().refine(isOwnReference, "invalid reference") }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: row } = await context.supabase.from("revolut_orders")
      .select("status, credits, environment, credited_at").eq("reference", data.reference).maybeSingle();
    if (!row) return { found: false as const };
    return { found: true as const, status: row.status, credits: row.credits, environment: row.environment, credited: !!row.credited_at };
  });
