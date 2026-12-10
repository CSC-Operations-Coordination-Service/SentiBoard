import type { Metadata } from "next";
import PageHeader from "@/components/PageHeader";
import { ROUTES, SITE_NAME } from "@/lib/routes";
import LegalContent, { type Block } from "@/features/legal/LegalContent";
import content from "@/features/legal/content/cookie-notice.content.json";

export const metadata: Metadata = {
  title: `${ROUTES.cookies.title} — ${SITE_NAME}`,
  alternates: { canonical: ROUTES.cookies.path },
  openGraph: {
    siteName: SITE_NAME,
    title: `${ROUTES.cookies.title} — ${SITE_NAME}`,
    type: "website",
    url: ROUTES.cookies.path,
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    site: "@sentinelonline_",
    creator: "@sentinelonline_",
    title: `${ROUTES.cookies.title} — ${SITE_NAME}`,
  },
};

export default function CookieNoticePage() {
  return (
    <>
      <PageHeader crumb={ROUTES.cookies.title} title={ROUTES.cookies.title} />
      <section className="wrap pad">
        <div className="legal">
          <LegalContent blocks={content.blocks as Block[]} />
        </div>
      </section>
    </>
  );
}
