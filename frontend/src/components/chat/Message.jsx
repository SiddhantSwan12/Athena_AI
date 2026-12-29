import { memo, useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Check, Copy, FileAudio, Image as ImageIcon, RotateCcw, Youtube } from "lucide-react";
import { toast } from "sonner";

import { parseCitation, remarkCitations, shownNumber, withShownNumbers } from "../../lib/citations";
import { YOUTUBE_SEEK_EVENT } from "../../lib/youtube";
import { DomainTag } from "../ui/Brand";
import ImageAuthenticityPanel from "./ImageAuthenticityPanel";
import InvestigationReport from "./InvestigationReport";
import MermaidDiagram from "./MermaidDiagram";
import SourceNotes from "./SourceNotes";
import VideoTimeline from "./VideoTimeline";

const remarkPlugins = [remarkGfm, remarkCitations];

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  if (!parts[0]) parts.shift();
  return parts.map((n, i) => (i ? String(n).padStart(2, "0") : n)).join(":");
}

function YouTubeAttachment({ attachment }) {
  const videoId = attachment.video_id;
  const [start, setStart] = useState(0);

  useEffect(() => {
    const seek = (event) => {
      if (event.detail?.videoId !== videoId) return;
      setStart(Math.max(0, Math.floor(event.detail.seconds || 0)));
    };
    window.addEventListener(YOUTUBE_SEEK_EVENT, seek);
    return () => window.removeEventListener(YOUTUBE_SEEK_EVENT, seek);
  }, [videoId]);

  if (!videoId) return null;
  return (
    <div>
      <iframe
        key={`${videoId}-${start}`}
        src={`https://www.youtube.com/embed/${videoId}?start=${start}&autoplay=${start > 0 ? 1 : 0}&rel=0`}
        title={`YouTube video ${videoId}`}
        className="aspect-video w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
      <p className="flex items-center gap-2 px-3 py-2 text-xs text-secondary">
        <Youtube className="h-4 w-4 shrink-0" />
        <span className="truncate">{attachment.url}</span>
        {start > 0 && <span className="tabular ml-auto shrink-0">{formatDuration(start)}</span>}
      </p>
    </div>
  );
}

function AudioAttachment({ attachment }) {
  return (
    <div className="space-y-2 p-3">
      <p className="flex items-center gap-2 text-sm">
        <FileAudio className="h-4 w-4 shrink-0" />
        <span className="truncate">{attachment.name || "Audio recording"}</span>
        {attachment.duration_seconds > 0 && (
          <span className="tabular shrink-0 text-tertiary">{formatDuration(attachment.duration_seconds)}</span>
        )}
      </p>
      {attachment.preview_url && (
        <audio controls preload="metadata" src={attachment.preview_url} className="h-9 w-full max-w-sm">
          <track kind="captions" />
        </audio>
      )}
      {attachment.transcript && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-brand">Transcript</summary>
          <p className="quote mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap text-[0.95rem]">{attachment.transcript}</p>
        </details>
      )}
    </div>
  );
}

function Attachment({ attachment }) {
  if (attachment.type === "youtube") return <YouTubeAttachment attachment={attachment} />;
  if (attachment.type === "audio") return <AudioAttachment attachment={attachment} />;
  if (attachment.preview_url) {
    return <img src={attachment.preview_url} alt={attachment.name || "Attached"} className="max-h-72 w-full object-contain" />;
  }
  return (
    <p className="flex items-center gap-2 p-3 text-sm">
      <ImageIcon className="h-4 w-4" /> {attachment.name || "Image"}
    </p>
  );
}

function Question({ message, onRetry }) {
  return (
    <div className="flex flex-col items-end gap-2" data-testid="message-user">
      <div className="max-w-[min(34rem,92%)] space-y-2">
        {message.attachments?.map((attachment, i) => (
          <div key={i} className="overflow-hidden rounded-xl border border-border bg-surface">
            <Attachment attachment={attachment} />
          </div>
        ))}
        <p className="ml-auto w-fit max-w-full whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand px-4 py-2.5 leading-relaxed text-brand-ink [overflow-wrap:anywhere]">
          {message.content}
        </p>
      </div>
      {message.error && (
        <div role="alert" className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm" data-testid="message-error">
          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--bad)" }}>
            <AlertTriangle className="h-4 w-4 shrink-0" /> {message.error}
          </span>
          <button type="button" onClick={() => onRetry(message)} className="btn btn-quiet !min-h-[2.25rem]" data-testid="retry-btn">
            <RotateCcw className="h-3.5 w-3.5" /> Try again
          </button>
        </div>
      )}
    </div>
  );
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("This browser didn't allow copying.");
    }
  };
  return (
    <button type="button" onClick={copy} className="inline-flex min-h-[2rem] items-center gap-1.5 font-medium hover:text-primary">
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/** What the model may render. Its text draws on web pages and uploads that may be hostile. */
function useMarkdown(isStreaming, counts, onCite) {
  return useMemo(
    () => ({
      pre: ({ children }) => <>{children}</>,
      // An image would load by itself, so its address could carry private text away.
      img: ({ src, alt }) => (
        <span className="text-tertiary">
          [image: {alt || "untitled"}
          {src ? `, ${src}` : ""}]
        </span>
      ),
      a: ({ href, children }) => {
        const citation = parseCitation(href);
        if (citation) {
          if (citation.number < 1 || citation.number > counts[citation.kind]) return <>[{children}]</>;
          const number = shownNumber(citation.kind, citation.number, counts.kb);
          return (
            <button type="button" className="cite" onClick={() => onCite(citation)} aria-label={`Source ${number}`}>
              {number}
            </button>
          );
        }
        return (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow">
            {children}
          </a>
        );
      },
      code: ({ node, className, children, ...props }) => {
        // react-markdown no longer says whether code is inline. A fenced block has a
        // language or ends in a newline; inline code has neither.
        const inline = !className && !String(children).includes("\n");
        if (inline) return <code {...props}>{children}</code>;
        if (/language-mermaid/.test(className || "")) {
          return isStreaming ? (
            <p className="my-3 rounded-lg border border-border p-4 text-sm text-tertiary">Drawing the diagram…</p>
          ) : (
            <MermaidDiagram code={String(children).replace(/\n$/, "")} />
          );
        }
        return (
          <pre>
            <code className={className}>{children}</code>
          </pre>
        );
      },
      table: ({ children }) => (
        <div className="my-3 overflow-x-auto">
          <table className="athena-table">{children}</table>
        </div>
      ),
      thead: ({ children }) => <thead className="athena-thead">{children}</thead>,
      tr: ({ children }) => <tr className="athena-tr">{children}</tr>,
      th: ({ children }) => <th className="athena-th">{children}</th>,
      td: ({ children }) => <td className="athena-td">{children}</td>,
    }),
    [isStreaming, counts, onCite]
  );
}

function Answer({ message }) {
  const [active, setActive] = useState(null);
  const documents = message.sources?.length || 0;
  const pages = message.web_sources?.length || 0;
  const counts = useMemo(() => ({ kb: documents, web: pages }), [documents, pages]);

  const onCite = useMemo(
    () => (citation) => {
      setActive(citation);
      const note = document.getElementById(`source-${citation.kind}-${citation.number}-${message.id}`);
      note?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      note?.focus({ preventScroll: true });
    },
    [message.id]
  );
  const components = useMarkdown(message.isStreaming, counts, onCite);

  return (
    <article
      className={`grid gap-x-10 gap-y-4 ${documents + pages ? "xl:grid-cols-[minmax(0,1fr)_19rem]" : ""}`}
      data-testid="message-assistant"
      aria-busy={message.isStreaming || undefined}
    >
      <div className="min-w-0">
        <div className="prose-athena">
          <ReactMarkdown remarkPlugins={remarkPlugins} components={components}>
            {message.content}
          </ReactMarkdown>
          {message.isStreaming && <span aria-hidden className="inline-block h-4 w-2 animate-pulse rounded-sm bg-brand align-[-2px]" />}
        </div>
        {!message.isStreaming && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 text-xs text-tertiary">
            {message.vertical && <DomainTag id={message.vertical} />}
            <CopyButton text={withShownNumbers(message.content, documents)} />
            {message.stopped && <span>Stopped early, so this answer isn't saved.</span>}
          </div>
        )}
        {(message.video?.timeline?.length > 0 || message.authenticity || message.investigation) && (
          <div className="mt-5 space-y-4">
            {message.investigation && <InvestigationReport investigation={message.investigation} />}
            {message.authenticity && <ImageAuthenticityPanel assessment={message.authenticity} />}
            {message.video?.timeline?.length > 0 && (
              <VideoTimeline
                timeline={message.video.timeline}
                videoId={message.video.video_id}
                credibility={message.video.credibility}
              />
            )}
          </div>
        )}
      </div>
      <SourceNotes messageId={message.id} sources={message.sources} webSources={message.web_sources} active={active} />
    </article>
  );
}

// Only the streaming answer changes between frames, so the others need not render again.
export default memo(function Message({ message, onRetry }) {
  return message.role === "user" ? <Question message={message} onRetry={onRetry} /> : <Answer message={message} />;
});
