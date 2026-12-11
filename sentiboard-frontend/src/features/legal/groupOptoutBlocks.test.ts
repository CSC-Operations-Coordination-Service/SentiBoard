import { describe, it, expect } from "vitest";
import { groupOptoutBlocks } from "./groupOptoutBlocks";
import type { Block } from "./LegalContent";

const STATUS: Block = { type: "optout-status", text: "Opted in" };
const MIDDLE: Block = { type: "p", text: "You can easily change this decision below:" };
const BUTTON: Block = { type: "optout-button", text: "I refuse cookies" };
const HEADING: Block = { type: "h2", text: "How to control cookies" };
const PARA: Block = { type: "p", text: "Some other paragraph." };

describe("groupOptoutBlocks", () => {
  it("collapses the optout-status → p → optout-button sequence into one optout-group", () => {
    const input: Block[] = [HEADING, PARA, STATUS, MIDDLE, BUTTON, PARA];
    const result = groupOptoutBlocks(input);
    expect(result).toEqual([
      HEADING,
      PARA,
      { type: "optout-group", middleText: MIDDLE.text },
      PARA,
    ]);
  });

  it("returns a copy unchanged when no optout blocks are present", () => {
    const input: Block[] = [HEADING, PARA];
    const result = groupOptoutBlocks(input);
    expect(result).toEqual([HEADING, PARA]);
    expect(result).not.toBe(input);
  });

  it("returns a copy unchanged when the optout blocks are out of order", () => {
    const input: Block[] = [HEADING, BUTTON, MIDDLE, STATUS, PARA];
    const result = groupOptoutBlocks(input);
    expect(result).toEqual([HEADING, BUTTON, MIDDLE, STATUS, PARA]);
  });
});
