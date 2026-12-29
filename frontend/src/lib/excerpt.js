/** Shorten a passage to whole sentences around the marked one, showing where it was cut. */
export function excerpt(text, highlight, limit = 420) {
  const at = highlight ? text.indexOf(highlight) : 0;
  if (text.length <= limit || at < 0) return text;
  const before = text.slice(0, at);
  const lead = before.match(/[^.!?]*[.!?]\s+$/)?.[0] || "";
  const start = lead && lead.length + highlight.length < limit ? at - lead.length : at;
  const rest = text.slice(start, start + limit);
  const minimum = at - start + highlight.length;
  const stop = Math.max(rest.lastIndexOf(". ") + 1, minimum);
  const end = start + stop;
  return `${start > 0 ? "… " : ""}${text.slice(start, end)}${end < text.length ? " …" : ""}`;
}
