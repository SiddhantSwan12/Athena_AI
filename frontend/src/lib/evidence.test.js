import { parseCitation, remarkCitations, withShownNumbers } from "./citations";
import { excerpt } from "./excerpt";

const paragraph = (...children) => ({ type: "root", children: [{ type: "paragraph", children }] });

test("citations become links and the text around them is kept", () => {
  const tree = paragraph({ type: "text", value: "Seven hours [KB Source 1][Web Source 12]. Done." });
  remarkCitations()(tree);
  const nodes = tree.children[0].children;
  expect(nodes.map((n) => n.url || n.value)).toEqual(["Seven hours ", "#cite-kb-1", "#cite-web-12", ". Done."]);
  expect(parseCitation("#cite-web-12")).toEqual({ kind: "web", number: 12 });
});

test("web pages are numbered on from the documents", () => {
  expect(withShownNumbers("A [KB Source 2] and B [Web Source 1].", 2)).toBe("A [2] and B [3].");
});

test("citations in code and ordinary links are left alone", () => {
  const code = { type: "inlineCode", value: "[KB Source 1]" };
  const link = { type: "link", url: "https://example.com", children: [{ type: "text", value: "[KB Source 1]" }] };
  const tree = paragraph(code, link);
  remarkCitations()(tree);
  expect(tree.children[0].children).toEqual([code, link]);
  expect(parseCitation("https://example.com/#cite-kb-1")).toBeNull();
  expect(parseCitation(undefined)).toBeNull();
});

test("an excerpt always contains the whole marked sentence", () => {
  const filler = "This sentence only fills space. ".repeat(20);
  const mark = "The marked sentence is here.";
  const text = `${filler}${mark} ${filler}`.trim();
  const short = excerpt(text, mark, 200);
  expect(short).toContain(mark);
  expect(short.length).toBeLessThan(215);
  expect(short.startsWith("… ") && short.endsWith(". …")).toBe(true);
  expect(excerpt(text, mark, 10)).toBe(`… ${mark} …`);
  expect(excerpt("Short text.", "")).toBe("Short text.");
});
