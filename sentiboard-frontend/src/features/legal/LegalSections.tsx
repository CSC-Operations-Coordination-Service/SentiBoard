import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import OptOutWidget from "@/features/consent/OptOutWidget";
import { splitText } from "./splitText";
import type { LinkRule, Segment } from "./splitText";
import s from "./legal.module.css";

/** Block types shared by all legal content JSON files.
 *  TypeScript infers JSON literal "type" fields as string, so we keep this wide
 *  and narrow at render time with === comparisons. */
type Block = { type: string; [key: string]: unknown };

type Section = {
  id: string;
  title: string;
  partHead?: string;
  blocks: Block[];
};

interface Content {
  intro?: string[];
  sections: Section[];
}

interface LegalSectionsProps {
  content: Content;
  toTopLabel: string;
  linkRules?: LinkRule[];
}

const DEFAULT_LINK_RULES: LinkRule[] = [
  {
    match: "corporatebranding@esa.int",
    href: "mailto:corporatebranding@esa.int",
  },
  { match: "Cookie Notice", href: ROUTES.cookies.path },
];

function RichText({ text, linkRules }: { text: string; linkRules: LinkRule[] }) {
  const segs: Segment[] = splitText(text, linkRules);
  return (
    <>
      {segs.map((seg, i) => {
        if (seg.kind === "link") {
          if (seg.href.startsWith("mailto:") || seg.href.startsWith("#")) {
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

function renderBlock(block: Block, bi: number, linkRules: LinkRule[]): ReactNode {
  if (block.type === "callout") {
    return (
      <div key={bi} className={s.callout}>
        <p>
          <RichText text={block.text as string} linkRules={linkRules} />
        </p>
      </div>
    );
  }

  if (block.type === "h3") {
    return <h3 key={bi}>{block.text as string}</h3>;
  }

  if (block.type === "ul") {
    const variant = block.variant as string | undefined;
    const items = block.items as string[];
    const cls = [s.bul, variant === "cols" && s.cols, variant === "check" && s.check]
      .filter(Boolean)
      .join(" ");
    return (
      <ul key={bi} className={cls}>
        {items.map((item, j) => (
          <li key={j}>
            <RichText text={item} linkRules={linkRules} />
          </li>
        ))}
      </ul>
    );
  }

  if (block.type === "types-cards") {
    type CardItem = { term: string; def: string };
    type Card = { heading: string; items: CardItem[] };
    const cards = block.cards as Card[];
    return (
      <div key={bi} className={s.types}>
        {cards.map((card, ci) => (
          <div key={ci} className={s.type}>
            <h4>{card.heading}</h4>
            <dl>
              {card.items.map((item, di) => (
                <div key={di}>
                  <dt>{item.term}</dt>
                  <dd>{item.def}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    );
  }

  if (block.type === "ckcat") {
    const variant = block.variant as string;
    const label = block.label as string;
    const nested = block.blocks as Block[];
    const cls = [s.ckcat, variant === "analytics" && s.analytics].filter(Boolean).join(" ");
    return (
      <div key={bi} className={cls}>
        <span className={s.lbl}>{label}</span>
        {nested.map((nb, ni) => renderBlock(nb, ni, linkRules))}
      </div>
    );
  }

  if (block.type === "optout") {
    return <OptOutWidget key={bi} middleText={block.middleText as string} />;
  }

  if (block.type === "contact") {
    type ContactItem = { label: string; email: string; href: string };
    const items = block.items as ContactItem[];
    return (
      <div key={bi} className={s.contact}>
        {items.map((item, ci) => (
          <a key={ci} href={item.href}>
            <small>{item.label}</small>
            <span>{item.email}</span>
          </a>
        ))}
      </div>
    );
  }

  /* default: p */
  return (
    <p key={bi}>
      <RichText text={block.text as string} linkRules={linkRules} />
    </p>
  );
}

export default function LegalSections({ content, toTopLabel, linkRules }: LegalSectionsProps) {
  const rules = linkRules ?? DEFAULT_LINK_RULES;

  return (
    <>
      {content.intro && content.intro.length > 0 && (
        <div className={s.intro}>
          {content.intro.map((text, i) => (
            <p key={i}>
              <RichText text={text} linkRules={rules} />
            </p>
          ))}
        </div>
      )}

      {content.sections.map((section, idx) => (
        <Fragment key={section.id}>
          {section.partHead && (
            <div className={s.partHead}>{section.partHead}</div>
          )}
          <section className={s.sec} id={section.id}>
            <h2>
              <span className={s.n}>{String(idx + 1).padStart(2, "0")}</span>
              {section.title}
            </h2>
            {section.blocks.map((block, bi) => renderBlock(block, bi, rules))}
          </section>
        </Fragment>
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
