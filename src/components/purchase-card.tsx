import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { CreditCard, Bitcoin, ShieldCheck, Sparkles, X, FileText, ScanSearch, Loader2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { billingSchema, type InvoiceBilling } from "@/lib/invoice-billing";
import { createPlisioInvoice } from "@/lib/plisio.functions";
import { createMollieCheckout, getMollieAvailability } from "@/lib/mollie.functions";
import { getPurchaseTaxQuote } from "@/lib/purchase-tax.functions";
import type { PurchaseTaxDecision } from "@/lib/purchase-tax";



export const PURCHASE_EVENT = "open-purchase-card";

// ---- shared open state (module-level) ----
let purchaseOpen = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

function setPurchaseOpen(v: boolean) {
  purchaseOpen = v;
  emit();
}

export function openPurchaseCard() {
  setPurchaseOpen(true);
}

export function closePurchaseCard() {
  setPurchaseOpen(false);
}

export function usePurchaseCardOpen() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => purchaseOpen,
    () => purchaseOpen
  );
}

export const ANALYSIS_COST = 98;
const CREDIT_OPTIONS = Array.from({ length: 10 }, (_, i) => (i + 1) * ANALYSIS_COST);

export function PurchaseCard() {
  const { t } = useTranslation();
  const open = usePurchaseCardOpen();
  const [billing,setBilling]=useState<InvoiceBilling>({email:"",name:"",address:"",city:"",postal:"",country:"",customerType:"individual",taxId:""});
  const billingValid=billingSchema.safeParse(billing).success;
  const [credits, setCredits] = useState<number>(ANALYSIS_COST);
  const [cardAvailable, setCardAvailable] = useState(false);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const requestId = useRef<string | null>(null);
  const [cryptoLoading, setCryptoLoading] = useState(false);
  const createPlisio = useServerFn(createPlisioInvoice);
  const createMollie = useServerFn(createMollieCheckout);
  const fetchAvailability = useServerFn(getMollieAvailability);
  const fetchTaxQuote = useServerFn(getPurchaseTaxQuote);
  const [cardLoading, setCardLoading] = useState(false);
  const [cardQuote, setCardQuote] = useState<{ id: string; decision: PurchaseTaxDecision } | null>(null);
  const [plisioQuote, setPlisioQuote] = useState<{ id: string; decision: PurchaseTaxDecision } | null>(null);
  const [taxLoading, setTaxLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setAvailabilityLoading(true);
    fetchAvailability({ data: { origin: window.location.origin } })
      .then(r => { if (alive) setCardAvailable(r.available); })
      .catch(() => { if (alive) setCardAvailable(false); })
      .finally(() => { if (alive) setAvailabilityLoading(false); });
    return () => { alive = false; };
  }, [open, fetchAvailability]);

  useEffect(() => {
    if (!open || !/^[A-Z]{2}$/.test(billing.country)) {
      setCardQuote(null);
      setPlisioQuote(null);
      setTaxLoading(false);
      return;
    }
    let alive = true;
    setTaxLoading(true);
    setCardQuote(null);
    setPlisioQuote(null);
    const origin = window.location.origin;
    const input = { credits, country: billing.country, customerType: billing.customerType, origin };
    Promise.all([
      fetchTaxQuote({ data: { ...input, gateway: "mollie" } }),
      fetchTaxQuote({ data: { ...input, gateway: "plisio" } }),
    ]).then(([card, crypto]) => {
      if (!alive) return;
      if (typeof card.quoteId === "string" && card.decision) setCardQuote({ id: card.quoteId, decision: card.decision });
      if (typeof crypto.quoteId === "string" && crypto.decision) setPlisioQuote({ id: crypto.quoteId, decision: crypto.decision });
    }).finally(() => { if (alive) setTaxLoading(false); });
    return () => { alive = false; };
  }, [open, credits, billing.country, billing.customerType, fetchTaxQuote]);

  async function handleCardPay() {
    if (cardLoading || !cardAvailable || !billingValid || !cardQuote) return;
    setCardLoading(true);
    requestId.current ??= crypto.randomUUID();
    try {
      const res = await createMollie({ data: { credits, billing, requestId: requestId.current, origin: window.location.origin, quoteId: cardQuote.id } });
      if ("error" in res) {
        if (res.error === "card_unavailable") setCardAvailable(false);
        if (res.error === "payment_finished") requestId.current = null;
        throw new Error("checkout_failed");
      }
      window.location.assign(res.checkout_url);
    } catch {
      toast.error(t("purchase.cardError"));
      setCardLoading(false);
    }
  }


  useEffect(() => {
    const handler = () => setPurchaseOpen(true);
    window.addEventListener(PURCHASE_EVENT, handler);
    return () => window.removeEventListener(PURCHASE_EVENT, handler);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div
        className="relative overflow-hidden rounded-2xl border border-primary/30 p-px shadow-glow max-w-4xl w-full"
        style={{
          background:
            "linear-gradient(135deg, color-mix(in oklab, var(--primary) 60%, transparent), color-mix(in oklab, var(--accent) 40%, transparent), transparent)",
        }}
      >
        <div className="relative rounded-[15px] bg-card/95 backdrop-blur-xl p-6 md:p-8 max-h-[90dvh] overflow-y-auto">
          {/* glow orbs */}
          <div
            aria-hidden
            className="absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl opacity-40"
            style={{ background: "radial-gradient(circle, var(--primary), transparent 70%)" }}
          />
          <div
            aria-hidden
            className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full blur-3xl opacity-30"
            style={{ background: "radial-gradient(circle, var(--accent), transparent 70%)" }}
          />
          {/* grid overlay */}
          <div
            aria-hidden
            className="absolute inset-0 opacity-[0.04] pointer-events-none"
            style={{
              backgroundImage:
                "linear-gradient(var(--foreground) 1px, transparent 1px), linear-gradient(90deg, var(--foreground) 1px, transparent 1px)",
              backgroundSize: "32px 32px",
            }}
          />

          <Button
            onClick={() => setPurchaseOpen(false)}
            aria-label={t("purchase.close")}
            className="absolute top-3 right-3 h-8 w-8 grid place-items-center rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground transition z-10"
          >
            <X className="h-4 w-4" />
          </Button>

          <div className="relative grid md:grid-cols-[1fr_auto] gap-8 items-center">
            <div>
              <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.25em] text-primary/90 mb-3">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("purchase.badge")}
              </div>
              <h3 className="text-2xl md:text-3xl font-semibold tracking-tight">
                {t("purchase.title")}
              </h3>
              <div className="mt-3 flex items-baseline gap-2">
                <span
                  className="text-4xl md:text-5xl font-bold tabular-nums bg-clip-text text-transparent"
                  style={{ backgroundImage: "var(--gradient-primary)" }}
                >
                  {t("purchase.pricePerAnalysis", { credits: ANALYSIS_COST })}
                </span>
                <span className="text-sm text-muted-foreground">{t("purchase.perAnalysis")}</span>
              </div>

              <div className="mt-4">
                <label className="block text-xs uppercase tracking-[0.2em] text-muted-foreground mb-2">
                  {t("purchase.selectPackage")}
                </label>
                <select
                  value={credits}
                  onChange={(e) => { setCredits(Number(e.target.value)); requestId.current = null; }}
                  disabled={cardLoading}
                  className="w-full max-w-sm rounded-xl border border-primary/30 bg-background/70 px-4 py-2.5 text-sm font-medium text-foreground hover:border-primary/60 focus:border-primary focus:outline-none cursor-pointer transition"
                >
                  {CREDIT_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {t("purchase.option", { credits: c, analyses: c / ANALYSIS_COST })}
                    </option>
                  ))}
                </select>
              </div>


              <fieldset disabled={cardLoading || cryptoLoading} className="mt-4 grid grid-cols-2 gap-2">
                <legend className="mb-2 font-semibold">{t("purchase.billing")}</legend>
                {(["email","name","address","city","postal","country","taxId"] as const).map(field=><label key={field} className="text-xs">{t("purchase.billing_"+field)}
                  <input type={field==="email"?"email":"text"} maxLength={field==="country"?2:field==="email"?254:180}
                    className="block w-full rounded border bg-background p-2" value={billing[field]} onChange={e=>{
                      setBilling({...billing,[field]:field==="country"?e.target.value.toUpperCase():e.target.value});requestId.current=null;
                    }}/></label>)}
                <label className="text-xs">{t("purchase.billing_type")}
                  <select className="block w-full rounded border bg-background p-2" value={billing.customerType} onChange={e=>{
                    setBilling({...billing,customerType:e.target.value==="business"?"business":"individual"});requestId.current=null;
                  }}><option value="individual">{t("purchase.billing_person")}</option><option value="business">{t("purchase.billing_company")}</option></select>
                </label>
              </fieldset>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground max-w-xl">
                {t("purchase.description")}
              </p>

              <ul className="mt-5 grid sm:grid-cols-2 gap-2 text-sm">
                <Feature icon={ScanSearch} text={t("purchase.features.evidence")} />
                <Feature icon={Sparkles} text={t("purchase.features.risk")} />
                <Feature icon={ShieldCheck} text={t("purchase.features.visual")} />
                <Feature icon={FileText} text={t("purchase.features.report")} />
              </ul>

              <p className="mt-4 text-[11px] text-muted-foreground/80 italic">
                {t("purchase.consent")}
              </p>
            </div>

            <div className="md:w-[290px] w-full flex flex-col gap-3">
              <div className="rounded-xl border border-primary/20 bg-background/60 p-3 space-y-3" aria-live="polite">
                <p className="text-xs font-semibold">{t("purchase.tax.title")}</p>
                {taxLoading && <p className="text-xs text-muted-foreground">{t("purchase.tax.loading")}</p>}
                {!taxLoading && cardQuote && <TaxQuoteSummary title={t("purchase.payCard")} decision={cardQuote.decision} />}
                {!taxLoading && plisioQuote && <TaxQuoteSummary title={t("purchase.payCrypto")} decision={plisioQuote.decision} />}
                {!taxLoading && !cardQuote && !plisioQuote && <p className="text-xs text-muted-foreground">{t("purchase.tax.unavailable")}</p>}
              </div>
              <Button
                onClick={handleCardPay}
                disabled={cardLoading || cryptoLoading || availabilityLoading || taxLoading || !cardAvailable || !billingValid || !cardQuote}
                className="disabled:opacity-60 group relative w-full overflow-hidden rounded-xl px-4 py-3.5 font-semibold text-primary-foreground shadow-glow transition hover:scale-[1.02] active:scale-[0.99] cursor-pointer"
                style={{ background: "var(--gradient-primary)" }}
              >
                <span className="relative flex items-center justify-center gap-2">
                  {cardLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />}
                  {t("purchase.payCard")}
                </span>
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent, color-mix(in oklab, white 35%, transparent), transparent)",
                  }}
                />
              </Button>

              <Button
                onClick={async () => {
                  if (cryptoLoading || !billingValid || !plisioQuote) return;
                  setCryptoLoading(true);
                  try {
                    const res = await createPlisio({ data: { credits, billing, quoteId: plisioQuote.id, origin: window.location.origin } });
                    if (res?.invoice_url) {
                      window.location.href = res.invoice_url;
                    } else {
                      throw new Error("missing invoice_url");
                    }
                  } catch (e) {
                    console.error("[plisio] create invoice error", e);
                    toast.error(t("purchase.cryptoError"));
                    setCryptoLoading(false);
                  }
                }}
                disabled={cryptoLoading || cardLoading || taxLoading || !billingValid || !plisioQuote}
                className="group relative w-full overflow-hidden rounded-xl px-4 py-3.5 font-semibold border border-primary/30 bg-background/60 backdrop-blur hover:border-primary/60 hover:text-primary transition disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="relative flex items-center justify-center gap-2">
                  {cryptoLoading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      {t("purchase.cryptoLoading")}
                    </>
                  ) : (
                    <>
                      <Bitcoin className="h-5 w-5 text-[color:var(--warning)]" />
                      {t("purchase.payCrypto")}
                    </>
                  )}
                </span>
              </Button>


              {!availabilityLoading && !cardAvailable && <p role="status" className="text-sm text-muted-foreground">{t("purchase.cardUnavailable")}</p>}

              <div className="mt-3 space-y-3">
                <PayGroup title={t("purchase.cardPayments")} items={cardBrands} />
                <PayGroup title={t("purchase.cryptoPayments")} items={cryptoBrands} />
              </div>
            </div>
          </div>

        </div>
      </div>


    </div>
  );
}


function TaxQuoteSummary({ title, decision }: { title: string; decision: PurchaseTaxDecision }) {
  const { t, i18n } = useTranslation();
  const money = (minor: number) => new Intl.NumberFormat(i18n.language, { style: "currency", currency: "EUR" }).format(minor / 100);
  return (
    <div className="border-t border-border/60 pt-2 text-xs space-y-1">
      <p className="font-medium">{title}</p>
      {decision.status === "decided" ? (
        <>
          <div className="flex justify-between gap-2"><span>{t("purchase.tax.net")}</span><span>{money(decision.netMinor!)}</span></div>
          <div className="flex justify-between gap-2"><span>{t("purchase.tax.tax")} ({(decision.rateBps ?? 0) / 100}%)</span><span>{money(decision.taxMinor!)}</span></div>
          <p className="text-muted-foreground">{decision.jurisdiction} · {t(`purchase.tax.${decision.treatment}`)}</p>
        </>
      ) : <p className="text-muted-foreground">{t("purchase.tax.review")}</p>}
      <div className="flex justify-between gap-2 font-semibold"><span>{t("purchase.tax.total")}</span><span>{money(decision.totalMinor)}</span></div>
      <p className="text-[11px] text-muted-foreground">{t("purchase.tax.finalPrice")}</p>
    </div>
  );
}

function Feature({ icon: Icon, text }: { icon: any; text: string }) {
  return (
    <li className="flex items-center gap-2 text-foreground/90">
      <span
        className="h-6 w-6 grid place-items-center rounded-md border border-primary/30 bg-primary/10"
      >
        <Icon className="h-3.5 w-3.5 text-primary" />
      </span>
      {text}
    </li>
  );
}

type BrandItem = { key: string; src: string; alt: string; bg?: string };

const CARD_CDN = "https://cdn.jsdelivr.net/gh/aaronfagan/svg-credit-card-payment-icons@main/flat-rounded";
const CRYPTO_CDN = "https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/svg/color";

const cardBrands: BrandItem[] = [
  { key: "visa", src: `${CARD_CDN}/visa.svg`, alt: "Visa" },
  { key: "mc", src: `${CARD_CDN}/mastercard.svg`, alt: "Mastercard" },
  { key: "amex", src: `${CARD_CDN}/amex.svg`, alt: "American Express" },
];

const cryptoBrands: BrandItem[] = [
  { key: "btc", src: `${CRYPTO_CDN}/btc.svg`, alt: "Bitcoin" },
  { key: "eth", src: `${CRYPTO_CDN}/eth.svg`, alt: "Ethereum" },
  { key: "usdt", src: `${CRYPTO_CDN}/usdt.svg`, alt: "Tether" },
  { key: "trx", src: `${CRYPTO_CDN}/trx.svg`, alt: "Tron" },
  { key: "bnb", src: `${CRYPTO_CDN}/bnb.svg`, alt: "BNB" },
];

function PayGroup({ title, items }: { title: string; items: BrandItem[] }) {
  return (
    <div>
      <div className="text-[11px] italic text-muted-foreground mb-2 text-center">{title}</div>
      <div className="flex flex-wrap gap-2 justify-center items-center">
        {items.map((it) => (
          <div
            key={it.key}
            className="h-10 w-14 rounded-md grid place-items-center shadow-sm overflow-hidden"
            style={{ background: it.bg ?? "#ffffff" }}
          >
            <img
              src={it.src}
              alt={it.alt}
              loading="lazy"
              className="max-h-7 max-w-[80%] object-contain"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

