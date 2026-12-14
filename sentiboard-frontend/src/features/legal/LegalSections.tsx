import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import { splitText } from "./splitText";
import type { LinkRule, Segment } from "./splitText";
import s from "./legal.module.css";

/** Block types from terms-conditions.content.json.
 *  TypeScript infers JSON literal "type" fields as string, so we keep this wide
 *  and narrow at render time with === comparisons. */
type Block = { type: string; text: string };

type Section = {
  id: string;
  title: string;
  blocks: Block[];
};

interface Content {
  intro: string[];
  sections: Section[];
}

interface LegalSectionsProps {
  content: Content;
  toTopLabel: string;
}

const LINK_RULES: LinkRule[] = [
  {
    match: "corporatebranding@esa.int",
    href: "mailto:corporatebranding@esa.int",
  },
  { match: "Cookie Notice", href: ROUTES.cookies.path },
];

function RichText({ text }: { text: string }) {
  const segs: Segment[] = splitText(text, LINK_RULES);
  return (
    <>
      {segs.map((seg, i) => {
        if (seg.kind === "link") {
          if (seg.href.startsWith("mailto:")) {
            return (
              <a key={i} href={seg.href}>
                {seg.value}
              </a>
            );
          }
          return (
            <Link key={i} href={seg.href}>
              {seg.value}
            </Link>
          );
        }
        return seg.value;
      })}
    </>
  );
}

export default function LegalSections({ content, toTopLabel }: LegalSectionsProps) {
  return (
    <>
      <div className={s.intro}>
        {content.intro.map((text, i) => (
          <p key={i}>
            <RichText text={text} />
          </p>
        ))}
      </div>

      {content.sections.map((section, idx) => (
        <section key={section.id} className={s.sec} id={section.id}>
          <h2>
            <span className={s.n}>{String(idx + 1).padStart(2, "0")}</span>
            {section.title}
          </h2>
          {section.blocks.map((block, bi) => {
            if (block.type === "callout") {
              return (
                <div key={bi} className={s.callout}>
                  <p>
                    <RichText text={block.text} />
                  </p>
                </div>
              );
            }
            return (
              <p key={bi}>
                <RichText text={block.text} />
              </p>
            );
          })}
        </section>
      ))}

      <a className={s.toTop} href="#top">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          aria-hidden="true"
          width="12"
          height="12"
        >
          <path d="m18 15-6-6-6 6" />
        </svg>
        {toTopLabel}
      </a>
    </>
  );
}
