import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, ExternalLink, Link2, MessageSquareText, Printer } from "lucide-react";
import { toast } from "sonner";

import AppShell from "../components/layout/AppShell";
import { convosApi } from "../lib/api";
import { useConnection } from "../lib/ConnectionContext";
import { outcomeOf, percentOf, verdictOf } from "../lib/status";

const EXAMPLE = "Fact-check this: adults need only five hours of sleep a night.";
const isWebAddress = (url) => /^https?:\/\//i.test(url || "");

function Outcome({ label, className = "" }) {
  const { label: name, color, icon: Icon } = outcomeOf(label);
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${className}`} style={{ color }}>
      <Icon className="h-4 w-4 shrink-0" /> {name}
    </span>
  );
}

function Report({ report }) {
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("This browser didn't allow copying.");
    }
  };

  return (
    <article className="mx-auto max-w-3xl py-8 sm:py-12 print:max-w-none print:py-0">
      <div className="mb-8 flex flex-wrap items-center gap-2 print:hidden">
        <Link to="/investigations" className="btn btn-text mr-auto !px-2">
          <ArrowLeft className="h-4 w-4" /> All reports
        </Link>
        <Link to={`/chat/${report.conversation_id}`} className="btn btn-quiet">
          <MessageSquareText className="h-4 w-4" /> Open the chat
        </Link>
        <button type="button" onClick={copyLink} className="btn btn-quiet" title="Only you can open it" data-testid="copy-investigation-link">
          {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <button type="button" onClick={() => window.print()} className="btn btn-quiet" data-testid="print-investigation">
          <Printer className="h-4 w-4" /> Print or save
        </button>
      </div>

      <h1 className="text-3xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">{report.title}</h1>
      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Outcome label={report.overall_label} className="text-lg" />
        {report.confidence > 0 && <span className="text-secondary">{percentOf(report.confidence)}% confidence</span>}
      </p>
      <p className="mt-4 text-lg leading-relaxed text-secondary">{report.summary}</p>
      <p className="mt-3 text-sm text-tertiary">
        From {report.input_type === "audio" || report.input_type === "image" ? "an" : "a"} {report.input_type} question, {new Date(report.created_at).toLocaleString()}
      </p>

      {report.claims?.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-bold">Checked claims</h2>
          <ol>
            {report.claims.map((claim, i) => {
              const { label, color, icon: Icon } = verdictOf(claim.verdict);
              return (
                <li key={claim.id || i} className="border-t border-border py-4 last:border-b">
                  <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color }}>
                    <Icon className="h-4 w-4" /> {label}
                    {claim.timestamp && claim.timestamp !== "00:00" && (
                      <span className="tabular ml-1 font-normal text-tertiary">at {claim.timestamp}</span>
                    )}
                  </p>
                  <p className="quote mt-1.5 text-lg">{claim.claim}</p>
                  {claim.explanation && <p className="mt-1.5 leading-relaxed text-secondary">{claim.explanation}</p>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {report.evidence?.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-bold">Evidence</h2>
          <ul className="space-y-2">
            {report.evidence.map((item, i) => (
              <li key={`${item.url || item.title}-${i}`}>
                {isWebAddress(item.url) ? (
                  <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex items-center gap-1.5">
                    {item.title} <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                ) : (
                  item.title
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {report.limitations?.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-bold">What this report can't tell you</h2>
          <ul className="list-disc space-y-1.5 pl-5 leading-relaxed text-secondary">
            {report.limitations.map((item, i) => <li key={i}>{item}</li>)}
          </ul>
        </section>
      )}
    </article>
  );
}

function ReportList({ reports }) {
  return (
    <div className="mx-auto max-w-3xl py-8 sm:py-12">
      <h1 className="text-3xl font-bold tracking-tight">Fact-check reports</h1>
      <p className="mt-2 max-w-xl leading-relaxed text-secondary">
        Ask Athena to fact-check something, or give it an image, recording or video. It checks each claim against evidence and keeps the report here.
      </p>
      {reports.length ? (
        <ul className="mt-8">
          {reports.map((report) => (
            <li key={report.id} className="border-t border-border last:border-b">
              <Link to={`/investigations/${report.id}`} className="group block py-4">
                <Outcome label={report.overall_label} className="text-sm" />
                <p className="mt-1 font-semibold group-hover:text-brand">{report.title}</p>
                <p className="mt-1 line-clamp-2 text-sm text-secondary">{report.summary}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 rounded-xl border border-dashed border-muted px-5 py-8 text-center">
          <p className="text-secondary">No reports yet. Try one with a claim from the sample library.</p>
          <Link to="/chat" state={{ draft: EXAMPLE }} className="btn btn-primary mt-4">Fact-check a claim</Link>
        </div>
      )}
    </div>
  );
}

export default function InvestigationsPage() {
  const { investigationId } = useParams();
  const { status } = useConnection();
  const [result, setResult] = useState({ id: null, data: null, error: "" });

  useEffect(() => {
    let live = true;
    (investigationId ? convosApi.getInvestigation(investigationId) : convosApi.listInvestigations())
      .then((data) => live && setResult({ id: investigationId, data, error: "" }))
      .catch((error) => {
        if (!live) return;
        const missing = error?.response?.status === 404;
        setResult({ id: investigationId, data: null, error: missing ? "This report doesn't exist, or it belongs to someone else." : "Reports can't be loaded right now." });
      });
    return () => {
      live = false;
    };
  }, [investigationId, status]);

  // Between two pages the previous result is still here; it must not be drawn as the new one.
  const { data, error } = result.id === investigationId ? result : {};
  return (
    <AppShell title={investigationId ? data?.title || "Report" : "Fact-check reports"} testid="investigations-page">
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 print:overflow-visible">
        {data ? (
          investigationId ? <Report report={data} /> : <ReportList reports={data} />
        ) : (
          <div className="py-24 text-center text-secondary">
            <p>{error || "Loading"}</p>
            {error && investigationId && <Link to="/investigations" className="link mt-3 inline-block">See all reports</Link>}
          </div>
        )}
      </div>
    </AppShell>
  );
}
