import { describe, expect, it } from 'vitest';
import { configuredTaxDecision, reviewTaxDecision, type TaxRuleSnapshot } from '@/lib/purchase-tax';

const context = { credits: 98, totalMinor: 9800, environment: 'test' as const, country: 'IE', customerType: 'individual' as const };
const rule: TaxRuleSnapshot = {
  jurisdiction: 'IE', treatment: 'domestic_standard', rateBasisPoints: 2300,
  note: 'TEST · Irish domestic VAT included at 23%.', issuerVat: 'TEST-REGISTERED-IE', sellerRegistrationVerified: true,
};

describe('protected purchase tax decision', () => {
  it('splits an Irish domestic standard-rate 98 EUR final price into 7967 net + 1833 VAT cents', () => {
    const decision = configuredTaxDecision(context, rule);
    expect(decision.status).toBe('decided');
    expect(decision.treatment).toBe('domestic_standard');
    expect(decision.jurisdiction).toBe('IE');
    expect(decision.rateBps).toBe(2300);
    expect(decision.netMinor).toBe(7967);
    expect(decision.taxMinor).toBe(1833);
    expect(decision.totalMinor).toBe(9800);
    expect(decision.lines[0]).toMatchObject({ netMinor: 7967, taxMinor: 1833, totalMinor: 9800, jurisdiction: 'IE', rateBps: 2300 });
  });
  it('never adds VAT on top of advertised final prices in any pack', () => {
    for (let analyses = 1; analyses <= 10; analyses++) {
      const totalMinor = analyses * 9800;
      const decision = configuredTaxDecision({ ...context, credits: analyses * 98, totalMinor }, rule);
      expect(decision.netMinor! + decision.taxMinor!).toBe(totalMinor);
      expect(decision.totalMinor).toBe(totalMinor);
    }
  });
  it('requires verified seller registration for the domestic standard treatment', () => {
    const decision = configuredTaxDecision(context, { ...rule, sellerRegistrationVerified: false });
    expect(decision).toMatchObject({ status: 'review_required', reason: 'seller_registration_unverified', netMinor: null, taxMinor: null, totalMinor: 9800 });
  });
  it('does not invent tax when no exact country/customer/product rule exists', () => {
    const decision = reviewTaxDecision({ ...context, country: 'BR' }, 'no_configured_rule');
    expect(decision).toMatchObject({ status: 'review_required', reason: 'no_configured_rule', treatment: 'review_required', netMinor: null, taxMinor: null, totalMinor: 9800 });
  });
  it.each(['reverse_charge', 'out_of_scope', 'exempt', 'zero_rated'] as const)('keeps %s distinct with zero tax and unchanged total', treatment => {
    const decision = configuredTaxDecision(context, { ...rule, treatment, rateBasisPoints: 0 });
    expect(decision).toMatchObject({ status: 'decided', treatment, taxMinor: 0, netMinor: 9800, totalMinor: 9800 });
  });
  it('rejects a non-zero rate incorrectly attached to reverse charge', () => {
    expect(() => configuredTaxDecision(context, { ...rule, treatment: 'reverse_charge' })).toThrow('invalid_zero_tax_rule');
  });
});
