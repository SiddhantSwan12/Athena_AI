import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Loader2, Search } from "lucide-react";

import { demoApi } from "../../lib/api";
import recorded from "../../lib/demoRuns.json";
import { excerpt } from "../../lib/excerpt";
import { DomainTag } from "../ui/Brand";
import Passage from "../ui/Passage";

const SAMPLES = Object.keys(recorded);
const REFUSED = "Who won the 1998 World Cup?";

function Result({ run }) {
  const { passages, searched, documents, took_ms: took, isRecording } = run;
  const [top, ...others] = passages;
  return (
    <div className="min-h-[17rem] px-5 pb-5 pt-4 sm:px-6" data-testid="demo-result">
      {top ? (
        <>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold">
              <FileText className="h-4 w-4 text-tertiary" /> {top.title}
            </span>
            <DomainTag id={top.vertical} className="text-tertiary" />
          </p>
          <Passage key={run.question} text={excerpt(top.content, top.highlight)} highlight={top.highlight} sweep className="mt-3 text-[1.08rem]" />
          {others.length > 0 && (
            <p className="mt-3 text-sm text-tertiary">
              {others.length === 1 ? "One more passage" : `${others.length} more passages`} also matched.
            </p>
          )}
        </>
      ) : (
        <div className="max-w-md py-8">
          <p className="text-lg font-semibold">Nothing in the sample library answers that.</p>
          <p className="mt-2 leading-relaxed text-secondary">
            No passage was relevant enough, so Athena says so instead of guessing. In the app you can add your own documents.
          </p>
        </div>
      )}
      <p className="mt-5 border-t border-border pt-3 text-sm text-secondary" data-testid="demo-trace">
        {isRecording
          ? "This is a saved result, because the server can't be reached right now."
          : `Searched ${searched} passages from ${documents} documents in ${took < 1 ? "under 1" : Math.round(took)} ms, just now on the server.`}
      </p>
    </div>
  );
}

/** A real search of the sample library. It needs no account, model or database. */
export default function LiveSearch() {
  const [input, setInput] = useState(SAMPLES[0]);
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const search = useCallback(async (question) => {
    const text = question.trim();
    if (text.length < 3) return;
    const turn = ++latest.current;
    setInput(text);
    setBusy(true);
    setError("");
    try {
      const result = await demoApi.search(text);
      if (!Array.isArray(result?.passages)) throw new Error("Unexpected answer");
      if (turn === latest.current) setRun(result);
    } catch (problem) {
      if (turn !== latest.current) return;
      if (recorded[text]) setRun({ ...recorded[text], isRecording: true });
      else {
        setError(
          problem?.response?.status === 422
            ? "Use between 3 and 300 characters."
            : "The server can't be reached right now, so only the sample questions work."
        );
      }
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    search(SAMPLES[0]);
  }, [search]);

  return (
    <div className="overflow-hidden rounded-2xl border border-muted bg-surface shadow-[0_24px_60px_-32px_rgb(14_60_76/0.45)]" data-testid="live-demo">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          search(input);
        }}
        className="flex items-center gap-2 border-b border-border p-3 focus-within:shadow-[inset_0_0_0_2px_rgb(var(--c-brand))] rounded-t-2xl sm:p-4"
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={300}
          aria-label="Ask the sample library"
          placeholder="Ask the sample library"
          className="min-w-0 flex-1 rounded-md bg-transparent px-2 py-2 text-lg font-medium !outline-none placeholder:text-tertiary"
          data-testid="demo-input"
        />
        <button type="submit" disabled={busy || input.trim().length < 3} className="btn btn-primary" aria-label="Search">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          <span className="hidden sm:inline">Search</span>
        </button>
      </form>
      <div aria-live="polite">
        {error ? (
          <p role="alert" className="px-6 py-8 text-secondary">{error}</p>
        ) : run ? (
          <Result run={run} />
        ) : (
          <div className="min-h-[17rem] px-6 py-8 text-secondary">Searching the sample library</div>
        )}
      </div>
      <div className="border-t border-border bg-paper px-5 py-3.5 sm:px-6">
        <p className="text-sm text-secondary">Try another, or type your own:</p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-0.5">
          {[...SAMPLES.slice(1), REFUSED].map((question) => (
            <button key={question} type="button" onClick={() => search(question)} className="min-h-[2rem] text-left text-sm font-medium text-brand hover:underline" data-testid="demo-sample">
              {question}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
