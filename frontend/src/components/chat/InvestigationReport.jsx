import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { outcomeOf, percentOf, tint, verdictOf } from "../../lib/status";

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The result of a fact-check. `example` drops the link, for use outside the app. */
export default function InvestigationReport({ investigation, example = false }) {
  if (!investigation) return null;
  const { label, color, icon: Icon } = outcomeOf(investigation.overall_label);
  const confidence = percentOf(investigation.confidence);

  return (
    <section className="w-full overflow-hidden rounded-xl border border-border bg-surface" aria-label="Fact-check report" data-testid="investigation-report">
      <div className="p-4 sm:p-5" style={{ background: tint(color, 9) }}>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-2 font-bold" style={{ color }}>
            <Icon className="h-5 w-5 shrink-0" /> {label}
          </span>
          {confidence > 0 && <span className="text-sm text-secondary">{confidence}% confidence</span>}
        </p>
        <p className="mt-2 text-sm leading-relaxed">{investigation.summary}</p>
      </div>

      {investigation.claims?.length > 0 && (
        <ol className="divide-y divide-border border-t border-border">
          {investigation.claims.map((claim, i) => {
            const verdict = verdictOf(claim.verdict);
            return (
              <li key={claim.id || i} className="px-4 py-3.5 sm:px-5">
                <p className="quote text-[1.05rem]">{claim.claim}</p>
                <p className="mt-1 text-sm leading-relaxed text-secondary">
                  <span className="mr-1.5 inline-flex items-center gap-1 font-semibold" style={{ color: verdict.color }}>
                    <verdict.icon className="h-3.5 w-3.5" /> {verdict.label}
                  </span>
                  {claim.explanation}
                </p>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-3 text-sm text-tertiary sm:px-5">
        <span>{count(investigation.evidence?.length || 0, "piece of evidence", "pieces of evidence")}</span>
        <span>{count(investigation.limitations?.length || 0, "limitation", "limitations")}</span>
        {!example && (
          <Link
            to={`/investigations/${investigation.id}`}
            className="ml-auto inline-flex items-center gap-1 font-semibold text-brand hover:underline"
            data-testid="open-investigation-report"
          >
            Full report <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </section>
  );
}
