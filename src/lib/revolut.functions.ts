import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isOwnReference } from "./revolut-core";
// Permanently retired for new purchases; retain owner-only historical reads.
export const getCardCheckoutMode = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .handler(async () => ({ mode: "unavailable" as const }));
export const createRevolutCheckout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async () => ({ error: "legacy_checkout_disabled" }));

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
