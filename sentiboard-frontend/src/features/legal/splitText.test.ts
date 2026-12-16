import { describe, it, expect } from "vitest";
import { splitText } from "./splitText";
import type { Segment, LinkRule } from "./splitText";

const EMAIL_RULE: LinkRule = {
  match: "corporatebranding@esa.int",
  href: "mailto:corporatebranding@esa.int",
};
const COOKIE_RULE: LinkRule = {
  match: "Cookie Notice",
  href: "/cookie-notice",
};

describe("splitText", () => {
  it("returns a single text segment when rules is empty", () => {
    expect(splitText("hello world", [])).toEqual<Segment[]>([
      { kind: "text", value: "hello world" },
    ]);
  });

  it("returns unchanged text segment when no rule matches", () => {
    expect(splitText("no match here", [EMAIL_RULE])).toEqual<Segment[]>([
      { kind: "text", value: "no match here" },
    ]);
  });

  it("splits on the email address", () => {
    const text =
      "For authorisation, please contact: corporatebranding@esa.int.";
    expect(splitText(text, [EMAIL_RULE])).toEqual<Segment[]>([
      { kind: "text", value: "For authorisation, please contact: " },
      {
        kind: "link",
        href: "mailto:corporatebranding@esa.int",
        value: "corporatebranding@esa.int",
      },
      { kind: "text", value: "." },
    ]);
  });

  it("splits on Cookie Notice", () => {
    const text = "please refer to our Cookie Notice.";
    expect(splitText(text, [COOKIE_RULE])).toEqual<Segment[]>([
      { kind: "text", value: "please refer to our " },
      { kind: "link", href: "/cookie-notice", value: "Cookie Notice" },
      { kind: "text", value: "." },
    ]);
  });

  it("match at the very start of the string", () => {
    expect(splitText("Cookie Notice is here.", [COOKIE_RULE])).toEqual<Segment[]>([
      { kind: "link", href: "/cookie-notice", value: "Cookie Notice" },
      { kind: "text", value: " is here." },
    ]);
  });

  it("match at the very end of the string produces no trailing text segment", () => {
    expect(splitText("See Cookie Notice", [COOKIE_RULE])).toEqual<Segment[]>([
      { kind: "text", value: "See " },
      { kind: "link", href: "/cookie-notice", value: "Cookie Notice" },
    ]);
  });

  it("applies two rules to the same text", () => {
    const text =
      "See Cookie Notice and contact corporatebranding@esa.int.";
    const result = splitText(text, [COOKIE_RULE, EMAIL_RULE]);
    expect(result).toEqual<Segment[]>([
      { kind: "text", value: "See " },
      { kind: "link", href: "/cookie-notice", value: "Cookie Notice" },
      { kind: "text", value: " and contact " },
      {
        kind: "link",
        href: "mailto:corporatebranding@esa.int",
        value: "corporatebranding@esa.int",
      },
      { kind: "text", value: "." },
    ]);
  });

  it("does not split already-linked segments with subsequent rules", () => {
    // Once a range is a link segment, later rules cannot touch it.
    const textRule: LinkRule = {
      match: "Cookie Notice",
      href: "/cookie-notice",
    };
    const overlapRule: LinkRule = {
      match: "Cookie",
      href: "/other",
    };
    const result = splitText("See Cookie Notice.", [textRule, overlapRule]);
    // "Cookie" is inside the link segment, the overlap rule must not re-split it.
    expect(result).toEqual<Segment[]>([
      { kind: "text", value: "See " },
      { kind: "link", href: "/cookie-notice", value: "Cookie Notice" },
      { kind: "text", value: "." },
    ]);
  });

  it("returns a single text segment for the empty string", () => {
    expect(splitText("", [EMAIL_RULE])).toEqual<Segment[]>([
      { kind: "text", value: "" },
    ]);
  });
});
