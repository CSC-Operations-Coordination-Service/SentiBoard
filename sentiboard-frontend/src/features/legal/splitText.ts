export type Segment =
  | { kind: "text"; value: string }
  | { kind: "link"; href: string; value: string };

export type LinkRule = { match: string; href: string };

/** Split `text` into plain-text and link segments by applying `rules` in order.
 *  Each rule replaces the first occurrence of `match` in every remaining text segment.
 *  Pure: no DOM, no React, no imports. */
export function splitText(text: string, rules: LinkRule[]): Segment[] {
  let result: Segment[] = [{ kind: "text", value: text }];
  for (const rule of rules) {
    const next: Segment[] = [];
    for (const seg of result) {
      if (seg.kind !== "text") {
        next.push(seg);
        continue;
      }
      const idx = seg.value.indexOf(rule.match);
      if (idx === -1) {
        next.push(seg);
        continue;
      }
      if (idx > 0) next.push({ kind: "text", value: seg.value.slice(0, idx) });
      next.push({ kind: "link", href: rule.href, value: rule.match });
      const rest = seg.value.slice(idx + rule.match.length);
      if (rest) next.push({ kind: "text", value: rest });
    }
    result = next;
  }
  return result;
}
