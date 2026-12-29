import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, FilePlus2, MessageSquareText, Trash2 } from "lucide-react";
import { toast } from "sonner";

import DocumentUploader from "../components/DocumentUploader";
import AppShell from "../components/layout/AppShell";
import { DomainTag } from "../components/ui/Brand";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { ingestApi } from "../lib/api";
import { useConnection } from "../lib/ConnectionContext";
import { errorMessage } from "../lib/errors";
import { SAMPLE_QUESTIONS } from "../lib/samples";

const passages = (n) => `${n} passage${n === 1 ? "" : "s"}`;
const questionFor = (title) => SAMPLE_QUESTIONS[title] || `What are the main points of “${title}”?`;

function Row({ document, onDelete }) {
  return (
    <li className="flex items-center gap-2 border-t border-border py-3 last:border-b" data-testid={`doc-card-${document.id}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={document.title}>{document.title}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-tertiary">
          <DomainTag id={document.vertical} />
          <span>{passages(document.chunks_count)}</span>
          {document.created_at && <span>Added {new Date(document.created_at).toLocaleDateString()}</span>}
        </p>
      </div>
      <Link to="/chat" state={{ draft: questionFor(document.title) }} className="btn btn-text !px-3" data-testid={`doc-ask-${document.id}`} aria-label={`Ask about ${document.title}`}>
        <MessageSquareText className="h-4 w-4" />
        <span className="hidden sm:inline">Ask about it</span>
      </Link>
      {onDelete && (
        <button type="button" onClick={() => onDelete(document)} aria-label={`Delete ${document.title}`} className="icon-btn" data-testid={`doc-delete-${document.id}`}>
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

function Added({ document, onAnother }) {
  return (
    <div className="flex flex-wrap items-center gap-4" data-testid="upload-done">
      <CheckCircle2 className="h-6 w-6 shrink-0" style={{ color: "var(--good)" }} />
      <p className="min-w-0 flex-1 basis-60">
        <strong className="font-semibold">{document.title}</strong> is ready.{" "}
        <span className="text-secondary">Athena split it into {passages(document.chunks_inserted)} it can quote.</span>
      </p>
      <div className="flex gap-2">
        <Link to="/chat" state={{ draft: questionFor(document.title) }} className="btn btn-primary">Ask about it</Link>
        <button type="button" onClick={onAnother} className="btn btn-quiet">Add another</button>
      </div>
    </div>
  );
}

export default function LibraryPage() {
  const { status } = useConnection();
  const [params, setParams] = useSearchParams();
  const adding = params.has("add");
  const [own, setOwn] = useState(null);
  const [shared, setShared] = useState([]);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(null);
  const [doomed, setDoomed] = useState(null);
  const [busy, setBusy] = useState(false);

  const setAdding = (on) => {
    setAdded(null);
    setParams(on ? { add: "1" } : {}, { replace: true });
  };

  const load = useCallback(() => {
    ingestApi
      .listDocuments()
      .then((list) => {
        setOwn(list);
        setFailed(false);
      })
      .catch(() => setFailed(true));
    ingestApi.listShared().then(setShared).catch(() => {});
  }, []);
  useEffect(load, [load, status]);

  const remove = async () => {
    setBusy(true);
    try {
      await ingestApi.deleteDocument(doomed.id);
      setOwn((list) => list.filter((d) => d.id !== doomed.id));
      setDoomed(null);
    } catch (error) {
      toast.error(errorMessage(error, "The document couldn't be deleted."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Library" testid="library-page">
      <div className="flex-1 overflow-y-auto px-4 sm:px-8">
        <div className="mx-auto max-w-3xl py-8 sm:py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Library</h1>
              <p className="mt-2 text-secondary">What Athena may quote in your answers. Only you can see what you add.</p>
            </div>
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className="btn btn-primary" data-testid="library-add-btn">
                <FilePlus2 className="h-4 w-4" /> Add a document
              </button>
            )}
          </div>

          {adding && (
            <section aria-label="Add a document" className="mt-6 rounded-xl border border-border bg-surface p-5 sm:p-6">
              {added ? (
                <Added document={added} onAnother={() => setAdded(null)} />
              ) : (
                <DocumentUploader
                  onCancel={() => setAdding(false)}
                  onAdded={(document) => {
                    setAdded(document);
                    load();
                  }}
                />
              )}
            </section>
          )}

          <section className="mt-10">
            <h2 className="mb-3 text-lg font-bold">Your documents</h2>
            {own ? (
              own.length ? (
                <ul>{own.map((d) => <Row key={d.id} document={d} onDelete={setDoomed} />)}</ul>
              ) : (
                <p className="rounded-xl border border-dashed border-muted px-5 py-8 text-center text-secondary">
                  Nothing here yet. Add a report, your notes or a chapter, then ask about it.
                </p>
              )
            ) : (
              <p className="text-secondary">{failed ? "Your documents can't be loaded right now." : "Loading your documents"}</p>
            )}
          </section>

          {shared.length > 0 && (
            <section className="mt-10">
              <h2 className="text-lg font-bold">Sample library</h2>
              <p className="mb-3 mt-1 text-sm text-secondary">Everyone can ask about these.</p>
              <ul>{shared.map((d) => <Row key={d.id} document={d} />)}</ul>
            </section>
          )}
        </div>
      </div>
      <ConfirmDialog
        item={doomed}
        title="Delete this document?"
        body={`“${doomed?.title}” will be removed for good, and Athena will stop quoting it. Answers you already have stay as they are.`}
        action="Delete document"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDoomed(null)}
      />
    </AppShell>
  );
}
