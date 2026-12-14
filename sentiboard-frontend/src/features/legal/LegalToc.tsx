"use client";

import { useState, useEffect } from "react";
import s from "./legal.module.css";

type Section = { id: string; title: string };

interface LegalTocProps {
  sections: Section[];
  tocHeading: string;
}

export default function LegalToc({ sections, tocHeading }: LegalTocProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const els = sections
      .map((sec) => document.getElementById(sec.id))
      .filter((el): el is HTMLElement => el !== null);

    if (els.length === 0) return;

    function spy() {
      const atEnd =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;

      let cur = els[0];
      for (const el of els) {
        if (el.getBoundingClientRect().top <= 130) cur = el;
      }
      if (atEnd) {
        const last = els
          .filter((el) => el.getBoundingClientRect().top < window.innerHeight)
          .pop();
        if (last) cur = last;
      }
      setActiveId(cur.id);
    }

    window.addEventListener("scroll", spy, { passive: true });
    spy();
    return () => window.removeEventListener("scroll", spy);
  }, [sections]);

  return (
    <nav className={s.toc} aria-label="On this page">
      <h2>{tocHeading}</h2>
      <ol>
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              className={activeId === section.id ? s.active : undefined}
            >
              {section.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
