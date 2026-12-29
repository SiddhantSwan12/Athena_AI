/*
 * The model cites as "[KB Source 2]" or "[Web Source 1]". This turns each one into a
 * link to that source's note. It works on text nodes only, so code is left alone.
 */
const CITATION = /\[(KB|Web) Source (\d{1,2})\]/g;

function split(text) {
  const nodes = [];
  let last = 0;
  for (const match of text.matchAll(CITATION)) {
    if (match.index > last) nodes.push({ type: "text", value: text.slice(last, match.index) });
    nodes.push({
      type: "link",
      url: `#cite-${match[1].toLowerCase()}-${match[2]}`,
      children: [{ type: "text", value: match[2] }],
    });
    last = match.index + match[0].length;
  }
  if (!nodes.length) return null;
  if (last < text.length) nodes.push({ type: "text", value: text.slice(last) });
  return nodes;
}

export function remarkCitations() {
  const visit = (node) => {
    if (!node.children || node.type === "link") return;
    node.children = node.children.flatMap((child) => {
      visit(child);
      return (child.type === "text" && split(child.value)) || [child];
    });
  };
  return visit;
}

/** Web pages are numbered on from the documents, so that no two sources share a number. */
export const shownNumber = (kind, number, documents) => (kind === "web" ? documents + number : number);

/** The answer as plain text to paste elsewhere, with the numbers shown on screen. */
export const withShownNumbers = (text, documents) =>
  text.replace(CITATION, (_all, kind, number) => `[${shownNumber(kind.toLowerCase(), Number(number), documents)}]`);

export function parseCitation(href) {
  const match = /^#cite-(kb|web)-(\d{1,2})$/.exec(href || "");
  return match && { kind: match[1], number: Number(match[2]) };
}
