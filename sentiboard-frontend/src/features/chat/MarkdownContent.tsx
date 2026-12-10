"use client";

import Link from "next/link";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import s from "./markdown-content.module.css";

const SENTI_LINK_PREFIX = "senti-link:";

// Converts mdast `html` nodes to `text` nodes so that rejected markers (which
// look like HTML to remark) remain visible as literal text instead of being
// silently dropped by the mdast → hast transform.
function remarkHtmlToText() {
  return (tree: { type: string; children?: unknown[] }) => {
    function walk(node: { type: string; children?: unknown[] }): void {
      if (node.type === "html") {
        node.type = "text";
        return;
      }
      if (Array.isArray(node.children)) {
        (node.children as typeof node[]).forEach(walk);
      }
    }
    walk(tree);
  };
}

interface Props {
  text: string;
  /** ref → bare href (no base path) or null for unknown pages. Built from validated link actions. */
  links?: Record<string, string | null>;
}

export default function MarkdownContent({ text, links }: Props) {
  return (
    <div className={s.prose}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkHtmlToText]}
        rehypePlugins={[rehypeKatex]}
        urlTransform={(url) =>
          url.startsWith(SENTI_LINK_PREFIX) ? url : defaultUrlTransform(url)
        }
        components={{
          img: () => null,
          a: (props) => {
            const { href } = props;
            if (typeof href === "string" && href.startsWith(SENTI_LINK_PREFIX)) {
              const ref = href.slice(SENTI_LINK_PREFIX.length);
              const url = links?.[ref] ?? null;
              if (url) {
                return <Link href={url}>{props.children}</Link>;
              }
              // Unknown page or null href: render plain text without a link.
              return <span>{props.children}</span>;
            }
            const externalHref =
              typeof href === "string" && /^https?:\/\//.test(href) ? href : undefined;
            return (
              <a href={externalHref} target="_blank" rel="noopener noreferrer">
                {props.children}
              </a>
            );
          },
          table: (props) => (
            <div className={s.tableWrap}>
              <table>{props.children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
