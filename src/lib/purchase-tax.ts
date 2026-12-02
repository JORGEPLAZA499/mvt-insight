import { z } from 'zod';

export const PURCHASE_PRODUCT_CODE = 'spyware_analysis_credits';
export const PURCHASE_CATEGORY = 'digital';
export const purchaseTaxTreatments = [
  'domestic_standard',
  'reverse_charge',
  'out_of_scope',
  'local_tax',
  'exempt',
  'zero_rated',
  'review_required',
] as const;
export type PurchaseTaxTreatment = (typeof purchaseTaxTreatments)[number];
export type PurchaseEnvironment = 'test' | 'live';
export type PurchaseGateway = 'mollie' | 'plisio';

export const purchaseTaxLineSchema = z.object({
  productCode: z.literal(PURCHASE_PRODUCT_CODE),
  description: z.string().min(1).max(240),
  credits: z.number().int().positive(),
  analyses: z.number().int().positive(),
  jurisdiction: z.string().regex(/^[A-Z]{2}$/).nullable(),
  treatment: z.enum(purchaseTaxTreatments),
  rateBps: z.number().int().min(0).max(10000).nullable(),
  netMinor: z.number().int().nonnegative().nullable(),
  taxMinor: z.number().int().nonnegative().nullable(),
  totalMinor: z.number().int().positive(),
});
export const purchaseTaxDecisionSchema = z.object({
  version: z.literal(1),
  status: z.enum(['decided', 'review_required']),
  reason: z.enum(['configured', 'no_configured_rule', 'seller_registration_unverified']),
  environment: z.enum(['test', 'live']),
  country: z.string().regex(/^[A-Z]{2}$/),
  customerType: z.enum(['individual', 'business']),
  currency: z.literal('EUR'),
  totalMinor: z.number().int().positive(),
  netMinor: z.number().int().nonnegative().nullable(),
  taxMinor: z.number().int().nonnegative().nullable(),
  jurisdiction: z.string().regex(/^[A-Z]{2}$/).nullable(),
  treatment: z.enum(purchaseTaxTreatments),
  rateBps: z.number().int().min(0).max(10000).nullable(),
  note: z.string().max(500),
  issuerVat: z.string().max(80).nullable(),
  lines: z.array(purchaseTaxLineSchema).length(1),
});
export type PurchaseTaxDecision = z.infer<typeof purchaseTaxDecisionSchema>;
export type PurchaseTaxLine = z.infer<typeof purchaseTaxLineSchema>;

export interface TaxDecisionContext {
  credits: number;
  totalMinor: number;
  environment: PurchaseEnvironment;
  country: string;
  customerType: 'individual' | 'business';
}
export interface TaxRuleSnapshot {
  jurisdiction: string | null;
  treatment: Exclude<PurchaseTaxTreatment, 'review_required'>;
  rateBasisPoints: number;
  note: string;
  issuerVat: string;
  sellerRegistrationVerified: boolean;
}

function productDescription(credits: number): string {
  return `SPYWARE Forensic Analyzer · ${credits} créditos (${credits / 98} análisis)`;
}

function decisionWithLine(context: TaxDecisionContext, values: {
  status: PurchaseTaxDecision['status'];
  reason: PurchaseTaxDecision['reason'];
  jurisdiction: string | null;
  treatment: PurchaseTaxTreatment;
  rateBps: number | null;
  netMinor: number | null;
  taxMinor: number | null;
  note: string;
  issuerVat: string | null;
}): PurchaseTaxDecision {
  const line: PurchaseTaxLine = {
    productCode: PURCHASE_PRODUCT_CODE,
    description: productDescription(context.credits),
    credits: context.credits,
    analyses: context.credits / 98,
    jurisdiction: values.jurisdiction,
    treatment: values.treatment,
    rateBps: values.rateBps,
    netMinor: values.netMinor,
    taxMinor: values.taxMinor,
    totalMinor: context.totalMinor,
  };
  return purchaseTaxDecisionSchema.parse({
    version: 1,
    environment: context.environment,
    country: context.country,
    customerType: context.customerType,
    currency: 'EUR',
    totalMinor: context.totalMinor,
    ...values,
    lines: [line],
  });
}

export function reviewTaxDecision(context: TaxDecisionContext, reason: 'no_configured_rule' | 'seller_registration_unverified'): PurchaseTaxDecision {
  return decisionWithLine(context, {
    status: 'review_required', reason, jurisdiction: null, treatment: 'review_required',
    rateBps: null, netMinor: null, taxMinor: null, issuerVat: null,
    note: reason === 'seller_registration_unverified'
      ? 'Tratamiento fiscal pendiente de verificación del registro del vendedor / Tax treatment pending seller-registration verification.'
      : 'Tratamiento fiscal no configurado; queda pendiente de revisión / Tax treatment not configured; pending review.',
  });
}

export function configuredTaxDecision(context: TaxDecisionContext, rule: TaxRuleSnapshot): PurchaseTaxDecision {
  if (rule.treatment === 'domestic_standard' && !rule.sellerRegistrationVerified) {
    return reviewTaxDecision(context, 'seller_registration_unverified');
  }
  const zeroTaxTreatments: PurchaseTaxTreatment[] = ['reverse_charge', 'out_of_scope', 'exempt', 'zero_rated'];
  if (zeroTaxTreatments.includes(rule.treatment) && rule.rateBasisPoints !== 0) {
    throw new Error('invalid_zero_tax_rule');
  }
  // Advertised prices are final and tax-inclusive. Integer cents are split once; never add VAT again.
  const netMinor = Math.round(context.totalMinor * 10000 / (10000 + rule.rateBasisPoints));
  const taxMinor = context.totalMinor - netMinor;
  return decisionWithLine(context, {
    status: 'decided', reason: 'configured', jurisdiction: rule.jurisdiction,
    treatment: rule.treatment, rateBps: rule.rateBasisPoints, netMinor, taxMinor,
    note: rule.note, issuerVat: rule.issuerVat || null,
  });
}
