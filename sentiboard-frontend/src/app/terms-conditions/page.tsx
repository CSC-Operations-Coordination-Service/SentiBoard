import type { Metadata } from "next";
import PageHeader from "@/components/PageHeader";
import { ROUTES, SITE_NAME } from "@/lib/routes";
import LegalContent, { type Block } from "@/features/legal/LegalContent";
import content from "@/features/legal/content/terms-conditions.content.json";

export const metadata: Metadata = {
  title: `${ROUTES.terms.title} — ${SITE_NAME}`,
  alternates: { canonical: ROUTES.terms.path },
  openGraph: {
    siteName: SITE_NAME,
    title: `${ROUTES.terms.title} — ${SITE_NAME}`,
    type: "website",
    url: ROUTES.terms.path,
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    site: "@sentinelonline_",
    creator: "@sentinelonline_",
    title: `${ROUTES.terms.title} — ${SITE_NAME}`,
  },
};

export default function TermsConditionsPage() {
  return (
    <>
      <PageHeader crumb={ROUTES.terms.title} title={ROUTES.terms.title} />
      <section className="wrap pad">
        <div className="legal">
          <LegalContent blocks={content.blocks as Block[]} />
        </div>
      </section>
    </>
  );
}
