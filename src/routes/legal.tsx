import { createFileRoute } from "@tanstack/react-router";
import { Mail, Phone, Shield } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PublicHeader } from "@/components/public-header";
import { PublicFooter } from "@/components/public-footer";
import i18n from "@/i18n";

export const Route = createFileRoute("/legal")({
  head: () => {
    const t = i18n.getFixedT(null, "translation");
    return {
      meta: [
        { title: `${t("landing.legal.title")} — MVT Insight` },
        { name: "description", content: t("landing.legal.body") },
        { property: "og:title", content: t("landing.legal.title") },
        { property: "og:description", content: t("landing.legal.body") },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: LegalPage,
});

function LegalPage() {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <PublicHeader anchorsToHome />
      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-20">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight mb-8 flex items-center gap-3">
          <Shield className="h-7 w-7 text-warning" />
          {t("landing.legal.title")}
        </h1>
        <div className="rounded-xl border border-warning/40 bg-warning/5 p-6">
          <p className="text-sm text-muted-foreground whitespace-pre-line">
            {t("landing.legal.body")}
          </p>
        </div>
        <section aria-labelledby="buyer-contact-title" className="mt-8 rounded-xl border border-border bg-card p-6">
          <h2 id="buyer-contact-title" className="text-xl font-semibold">{t("landing.legal.contactTitle")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t("landing.legal.contactBody", { company: "RPJ SOFTWARE INNOVATION LIMITED" })}</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <a href="tel:+447418356975" className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm font-medium hover:border-primary">
              <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="sr-only">{t("landing.legal.phoneLabel")}: </span>+44 7418 356975
            </a>
            <a href="mailto:info@rpjsoftware.com" className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm font-medium hover:border-primary">
              <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="sr-only">{t("landing.legal.emailLabel")}: </span>info@rpjsoftware.com
            </a>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
