import { assertEquals } from "jsr:@std/assert@1";
import { invoiceTaxView } from "./invoice-tax-view.ts";

Deno.test("PDF and email view reuse the fixed Irish TEST product line",()=>{
  const view=invoiceTaxView({amount_minor:9800,currency:"EUR",tax_decision:{status:"decided",note:"TEST rule",issuerVat:"TEST-REGISTERED-IE",lines:[{
    description:"SPYWARE · 98 créditos (1 análisis)",netMinor:7967,taxMinor:1833,totalMinor:9800,jurisdiction:"IE",treatment:"domestic_standard",rateBps:2300,
  }]}});
  assertEquals(view,{description:"SPYWARE · 98 créditos (1 análisis)",netMinor:7967,taxMinor:1833,totalMinor:9800,jurisdiction:"IE",treatment:"domestic_standard",rateBps:2300,note:"TEST rule",issuerVat:"TEST-REGISTERED-IE"});
});

Deno.test("historical rendering uses only its stored amounts and never rewrites the job",()=>{
  const job={description:"Historical sale",amount_minor:9800,vat_rate:23,tax_country:"IE",tax_note:"Historical note",issuer_vat:"HISTORICAL"};
  const before=JSON.stringify(job);
  const view=invoiceTaxView(job);
  assertEquals(view.netMinor,7967);assertEquals(view.taxMinor,1833);assertEquals(view.totalMinor,9800);assertEquals(view.treatment,"historical_snapshot");
  assertEquals(JSON.stringify(job),before);
});
