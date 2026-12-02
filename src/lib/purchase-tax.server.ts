import type { InvoiceBilling } from './invoice-billing';
import { packFor } from './mollie-core';
import {
  configuredTaxDecision,
  PURCHASE_CATEGORY,
  purchaseTaxDecisionSchema,
  reviewTaxDecision,
  type PurchaseEnvironment,
  type PurchaseGateway,
  type PurchaseTaxDecision,
  type TaxRuleSnapshot,
} from './purchase-tax';

export interface PurchaseTaxQuote {
  id: string;
  decision: PurchaseTaxDecision;
}

export async function createPurchaseTaxQuote(
  userId: string,
  gateway: PurchaseGateway,
  environment: PurchaseEnvironment,
  credits: number,
  billing: Pick<InvoiceBilling, 'country' | 'customerType'>,
): Promise<PurchaseTaxQuote> {
  const pack = packFor(credits);
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const today = new Date().toISOString().slice(0, 10);
  const { data: rules, error: ruleError } = await db.from('rpj_invoice_tax_rules')
    .select('jurisdiction,treatment,rate_basis_points,note,issuer_vat,seller_registration_verified')
    .eq('environment', environment).eq('country', billing.country).eq('customer_type', billing.customerType)
    .eq('category', PURCHASE_CATEGORY).lte('starts_on', today)
    .or(`ends_before.is.null,ends_before.gt.${today}`).order('starts_on', { ascending: false }).limit(1);
  if (ruleError) throw new Error('tax_quote_unavailable');
  const rule = rules?.[0];
  const context = { credits, totalMinor: pack.amountMinor, environment, country: billing.country, customerType: billing.customerType };
  let decision: PurchaseTaxDecision;
  if (!rule) {
    decision = reviewTaxDecision(context, 'no_configured_rule');
  } else {
    const snapshot: TaxRuleSnapshot = {
      jurisdiction: rule.jurisdiction,
      treatment: rule.treatment as TaxRuleSnapshot['treatment'],
      rateBasisPoints: rule.rate_basis_points ?? 0,
      note: rule.note,
      issuerVat: rule.issuer_vat,
      sellerRegistrationVerified: rule.seller_registration_verified,
    };
    decision = configuredTaxDecision(context, snapshot);
  }
  const { data: quote, error } = await db.from('purchase_tax_quotes').insert({
    account_id: userId, gateway, environment, product_code: 'spyware_analysis_credits', credits,
    billing_country: billing.country, customer_type: billing.customerType, decision,
  }).select('id').single();
  if (error || !quote) throw new Error('tax_quote_unavailable');
  return { id: quote.id, decision };
}

export async function purchaseTaxQuoteForCheckout(
  userId: string,
  quoteId: string,
  gateway: PurchaseGateway,
  environment: PurchaseEnvironment,
  credits: number,
  billing: Pick<InvoiceBilling, 'country' | 'customerType'>,
): Promise<PurchaseTaxQuote> {
  const pack = packFor(credits);
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data: quote, error } = await db.from('purchase_tax_quotes').select('*').eq('id', quoteId).eq('account_id', userId).maybeSingle();
  if (error || !quote || quote.gateway !== gateway || quote.environment !== environment || quote.credits !== credits
    || quote.billing_country !== billing.country || quote.customer_type !== billing.customerType) {
    throw new Error('tax_quote_mismatch');
  }
  const decision = purchaseTaxDecisionSchema.parse(quote.decision);
  if (decision.totalMinor !== pack.amountMinor || decision.environment !== environment
    || decision.country !== billing.country || decision.customerType !== billing.customerType) {
    throw new Error('tax_quote_mismatch');
  }
  return { id: quote.id, decision };
}
