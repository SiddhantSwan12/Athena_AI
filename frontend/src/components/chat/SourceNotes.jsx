import { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import Passage from "../ui/Passage";
import { shownNumber } from "../../lib/citations";
import { percentOf } from "../../lib/status";

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const isWebAddress = (url) => /^https?:\/\//i.test(url || "");

function Note({ id, number, active, children }) {
  return (
    <li
      id={id}
      data-testid={id}
      tabIndex={-1}
      className={`grid scroll-mt-6 grid-cols-[1.35rem_minmax(0,1fr)] gap-2.5 rounded-lg p-2.5 text-sm outline-none transition-colors ${
        active ? "bg-brand/10" : ""
      }`}
    >
      <span className="cite pointer-events-none !mx-0">{number}</span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

function DocumentNote({ source }) {
  const [open, setOpen] = useState(false);
  const { highlight = "", content = "" } = source;
  const hasMore = content.length > (highlight.length || 220);
  return (
    <>
      <p className="font-semibold leading-snug">{source.title || "Document"}</p>
      <Passage
        text={content}
        highlight={highlight}
        only={!open}
        className={`mt-1.5 text-[0.95rem] ${!open && !highlight ? "line-clamp-4" : ""}`}
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-tertiary">
        <span className="tabular">{percentOf(source.similarity)}% match</span>
        {hasMore && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex min-h-[1.75rem] items-center gap-1 font-medium text-brand"
          >
            {open ? "Show less" : "Show the passage"}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
    </>
  );
}

function WebNote({ source }) {
  const title = source.title || hostOf(source.url) || "Web page";
  return (
    <>
      {isWebAddress(source.url) ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold leading-snug hover:underline">
          {title}
          <ExternalLink className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-tertiary" aria-label="(opens in a new tab)" />
        </a>
      ) : (
        <p className="font-semibold leading-snug">{title}</p>
      )}
      <p className="mt-0.5 text-xs text-tertiary">{hostOf(source.url)}</p>
      <Passage text={source.content} className="mt-1.5 line-clamp-4 text-[0.95rem]" />
    </>
  );
}

/** The sources of one answer, kept beside it like notes in a margin. */
export default function SourceNotes({ messageId, sources = [], webSources = [], active }) {
  if (!sources.length && !webSources.length) return null;
  const note = (kind, number) => ({
    id: `source-${kind}-${number}-${messageId}`,
    number: shownNumber(kind, number, sources.length),
    active: active?.kind === kind && active.number === number,
  });
  return (
    <aside aria-label="Sources" className="min-w-0" data-testid="source-list">
      {sources.length > 0 && (
        <>
          <h3 className="px-2.5 pb-1 text-xs font-semibold text-tertiary">From documents</h3>
          <ol className="space-y-1">
            {sources.map((source, i) => (
              <Note key={source.id || i} {...note("kb", i + 1)}>
                <DocumentNote source={source} />
              </Note>
            ))}
          </ol>
        </>
      )}
      {webSources.length > 0 && (
        <>
          <h3 className="px-2.5 pb-1 pt-3 text-xs font-semibold text-tertiary">From the web</h3>
          <ol className="space-y-1">
            {webSources.map((source, i) => (
              <Note key={source.url || i} {...note("web", i + 1)}>
                <WebNote source={source} />
              </Note>
            ))}
          </ol>
        </>
      )}
    </aside>
  );
}
