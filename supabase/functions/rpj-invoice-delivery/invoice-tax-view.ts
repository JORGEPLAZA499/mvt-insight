export function invoiceTaxView(j:any) {
  const line=j.tax_decision?.status==="decided"?j.tax_decision.lines?.[0]:null;
  if(line) return {
    description:line.description,netMinor:line.netMinor,taxMinor:line.taxMinor,totalMinor:line.totalMinor,
    jurisdiction:line.jurisdiction,treatment:line.treatment,rateBps:line.rateBps,
    note:j.tax_decision.note,issuerVat:j.tax_decision.issuerVat,
  };
  // Read-only fallback for historical jobs: use only amounts and rates already fixed on that job.
  const rateBps=Math.round(Number(j.vat_rate??0)*100);
  const netMinor=Math.round(j.amount_minor*10000/(10000+rateBps));
  return {description:j.description,netMinor,taxMinor:j.amount_minor-netMinor,totalMinor:j.amount_minor,
    jurisdiction:j.tax_country,treatment:"historical_snapshot",rateBps,note:j.tax_note||"",issuerVat:j.issuer_vat};
}
