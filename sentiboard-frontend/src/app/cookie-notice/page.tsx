import { Fragment } from "react";
import type { Metadata } from "next";
import { Suspense } from "react";
import PageHeader from "@/components/PageHeader";
import SpaceBackdrop from "@/components/SpaceBackdrop";
import { ROUTES, SITE_NAME } from "@/lib/routes";
import { asset } from "@/lib/asset";
import LegalToc from "@/features/legal/LegalToc";
import LegalSections from "@/features/legal/LegalSections";
import type { LinkRule } from "@/features/legal/splitText";
import content from "@/features/legal/content/cookie-notice.content.json";
import strings from "@/features/legal/content/legal-ui.strings.json";
import s from "@/features/events/events.module.css";
import ls from "@/features/legal/legal.module.css";

const COOKIE_HERO_IMG = asset("/assets/img/modules/cookie-notice.jpg");

const COOKIE_LINK_RULES: LinkRule[] = [
  { match: "contact us", href: "#contact" },
  { match: "Opt-out", href: "#control" },
  {
    match: "dpo@esa.int",
    href: "mailto:dpo@esa.int?cc=sentiboard@coordination-service.eu",
  },
];

const TOC_GROUPS = [
  { beforeId: "privacy", label: strings.strings.tocGroupPrivacy },
  { beforeId: "cookie-notice", label: strings.strings.tocGroupCookies },
];

const TOC_META = {
  text: strings.strings.cookieTocMeta,
  emailLabel: "dpo@esa.int",
  emailHref: "mailto:dpo@esa.int?cc=sentiboard@coordination-service.eu",
};

export const metadata: Metadata = {
  title: `${ROUTES.cookies.title} — ${SITE_NAME}`,
  description: strings.strings.cookieHeroSubtitle,
  alternates: { canonical: ROUTES.cookies.path },
  openGraph: {
    siteName: SITE_NAME,
    title: `${ROUTES.cookies.title} — ${SITE_NAME}`,
    description: strings.strings.cookieHeroSubtitle,
    type: "website",
    url: ROUTES.cookies.path,
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    site: "@sentinelonline_",
    creator: "@sentinelonline_",
    title: `${ROUTES.cookies.title} — ${SITE_NAME}`,
    description: strings.strings.cookieHeroSubtitle,
  },
};

export default function CookieNoticePage() {
  return (
    <>
      {/* id="top" is the anchor target for the Back-to-top link */}
      <div id="top" className={s.headArt}>
        <PageHeader
          title={ROUTES.cookies.title}
          subtitle={strings.strings.cookieHeroSubtitle}
          img={COOKIE_HERO_IMG}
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
                    {content.sections.map((sec) => {
                      const group = TOC_GROUPS.find(
                        (g) => g.beforeId === sec.id,
                      );
                      return (
                        <Fragment key={sec.id}>
                          {group && <li className={ls.grp}>{group.label}</li>}
                          <li>
                            <a href={`#${sec.id}`}>{sec.title}</a>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ol>
                  <div className={ls.tocMeta}>
                    {TOC_META.text}
                    <br />
                    <a href={TOC_META.emailHref}>{TOC_META.emailLabel}</a>
                  </div>
                </nav>
              }
            >
              <LegalToc
                sections={content.sections}
                tocHeading={strings.strings.tocHeading}
                tocGroups={TOC_GROUPS}
                tocMeta={TOC_META}
              />
            </Suspense>

            <article className={ls.article}>
              <LegalSections
                content={content}
                toTopLabel={strings.strings.toTopLabel}
                linkRules={COOKIE_LINK_RULES}
              />
            </article>
          </div>
        </div>
      </div>
    </>
  );
}
