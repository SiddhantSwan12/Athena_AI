/** Quoted source text, with the sentence that was used marked. */
export default function Passage({ text = "", highlight = "", only = false, sweep = false, className = "" }) {
  const mark = <mark className={`evidence ${sweep ? "sweep" : ""}`}>{highlight}</mark>;
  const start = highlight ? text.indexOf(highlight) : -1;
  let content = text;
  if (start >= 0) {
    content = only ? (
      mark
    ) : (
      <>
        {text.slice(0, start)}
        {mark}
        {text.slice(start + highlight.length)}
      </>
    );
  }
  return <p className={`quote ${className}`}>{content}</p>;
}
