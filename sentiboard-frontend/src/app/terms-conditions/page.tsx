import type { Metadata } from "next";
import { Suspense } from "react";
import PageHeader from "@/components/PageHeader";
import SpaceBackdrop from "@/components/SpaceBackdrop";
import { ROUTES, SITE_NAME } from "@/lib/routes";
import { asset } from "@/lib/asset";
import LegalToc from "@/features/legal/LegalToc";
import LegalSections from "@/features/legal/LegalSections";
import content from "@/features/legal/content/terms-conditions.content.json";
import strings from "@/features/legal/content/legal-ui.strings.json";
import s from "@/features/events/events.module.css";
import ls from "@/features/legal/legal.module.css";

const TERMS_HERO_IMG = asset("/assets/img/modules/terms-conditions.jpg");

export const metadata: Metadata = {
  title: `${ROUTES.terms.title} — ${SITE_NAME}`,
  description: strings.strings.termsHeroSubtitle,
  alternates: { canonical: ROUTES.terms.path },
  openGraph: {
    siteName: SITE_NAME,
    title: `${ROUTES.terms.title} — ${SITE_NAME}`,
    description: strings.strings.termsHeroSubtitle,
    type: "website",
    url: ROUTES.terms.path,
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    site: "@sentinelonline_",
    creator: "@sentinelonline_",
    title: `${ROUTES.terms.title} — ${SITE_NAME}`,
    description: strings.strings.termsHeroSubtitle,
  },
};

export default function TermsConditionsPage() {
  return (
    <>
      {/* id="top" is the anchor target for the Back-to-top link */}
      <div id="top" className={s.headArt}>
        <PageHeader
          title={ROUTES.terms.title}
          subtitle={strings.strings.termsHeroSubtitle}
          img={TERMS_HERO_IMG}
        />
      </div>

      <div className={`${s.page} ${ls.legalPageBg}`}>
        {/* SpaceBackdrop sets --sb-earth-h on this element so .headArt+.page padding-bottom works */}
        <SpaceBackdrop page={1} />

        <div className={s.inner}>
          <div className={ls.layout}>
            {/* Client component: highlights the section in view after hydration */}
            <Suspense
              fallback={
                <nav className={ls.toc} aria-label="On this page">
                  <h2>{strings.strings.tocHeading}</h2>
                  <ol>
                    {content.sections.map((sec) => (
                      <li key={sec.id}>
                        <a href={`#${sec.id}`}>{sec.title}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
              }
            >
              <LegalToc
                sections={content.sections}
                tocHeading={strings.strings.tocHeading}
              />
            </Suspense>

            <article className={ls.article}>
              <LegalSections
                content={content}
                toTopLabel={strings.strings.toTopLabel}
              />
            </article>
          </div>
        </div>
      </div>
    </>
  );
}
