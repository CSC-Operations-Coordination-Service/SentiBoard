import type { Block } from "./LegalContent";

export type OptoutGroup = { type: "optout-group"; middleText: string };
export type GroupedBlock = Block | OptoutGroup;

/** Finds the consecutive sequence optout-status → p → optout-button and replaces it with a
 *  single optout-group item. If the sequence is absent or out of order, returns a copy unchanged. */
export function groupOptoutBlocks(blocks: Block[]): GroupedBlock[] {
  for (let i = 0; i < blocks.length - 2; i++) {
    const a = blocks[i];
    const b = blocks[i + 1];
    const c = blocks[i + 2];
    if (a.type === "optout-status" && b.type === "p" && c.type === "optout-button") {
      const group: OptoutGroup = { type: "optout-group", middleText: b.text };
      return [...blocks.slice(0, i), group, ...blocks.slice(i + 3)];
    }
  }
  return [...blocks];
}
