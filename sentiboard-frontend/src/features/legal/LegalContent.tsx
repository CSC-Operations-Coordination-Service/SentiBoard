import { groupOptoutBlocks } from "./groupOptoutBlocks";
import OptOutWidget from "@/features/consent/OptOutWidget";

export type Block =
  | { type: "h2" | "h3" | "h4"; text: string }
  | { type: "p"; text: string; lead?: string }
  | { type: "ul"; items: string[] }
  | { type: "optout-status" | "optout-button"; text: string };

export default function LegalContent({ blocks }: { blocks: Block[] }) {
  const grouped = groupOptoutBlocks(blocks);
  return (
    <>
      {grouped.map((block, i) => {
        switch (block.type) {
          case "h2":
            return <h2 key={i}>{block.text}</h2>;
          case "h3":
            return <h3 key={i}>{block.text}</h3>;
          case "h4":
            return <h4 key={i}>{block.text}</h4>;
          case "p":
            return (
              <p key={i}>
                {block.lead ? (
                  <>
                    <strong>{block.lead}</strong> {block.text}
                  </>
                ) : (
                  block.text
                )}
              </p>
            );
          case "ul":
            return (
              <ul key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            );
          case "optout-group":
            return <OptOutWidget key={i} middleText={block.middleText} />;
          case "optout-status":
          case "optout-button":
            return null;
        }
      })}
    </>
  );
}
