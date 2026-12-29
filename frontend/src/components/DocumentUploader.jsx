import { useState } from "react";
import { useDropzone } from "react-dropzone";
import { FileText, Loader2, Upload, X } from "lucide-react";

import { ingestApi } from "../lib/api";
import { DOMAINS } from "../lib/domains";
import { errorMessage } from "../lib/errors";

const MAX_MB = 4;
const REJECTED = {
  "file-too-large": `That file is larger than ${MAX_MB} MB.`,
  "file-invalid-type": "Use a PDF, TXT or Markdown file.",
  "too-many-files": "Add one file at a time.",
};

/** Adds a document from a file or pasted text. Calls onAdded with the API's result. */
export default function DocumentUploader({ onAdded, onCancel }) {
  const [mode, setMode] = useState("file");
  const [file, setFile] = useState(null);
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("education");
  const [progress, setProgress] = useState(null); // null while idle, else 0 to 1
  const [error, setError] = useState("");
  const busy = progress !== null;

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: false,
    disabled: busy,
    maxSize: MAX_MB * 1024 * 1024,
    accept: { "application/pdf": [".pdf"], "text/plain": [".txt"], "text/markdown": [".md"] },
    onDrop: ([accepted], [rejected]) => {
      if (rejected) {
        setError(REJECTED[rejected.errors[0].code] || "That file can't be used.");
        return;
      }
      if (!accepted) return;
      setError("");
      setFile(accepted);
      setTitle((t) => t || accepted.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    },
  });

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (mode === "file" && !file) return setError("Choose a file first.");
    if (mode === "text" && text.trim().length < 50) return setError("Paste at least 50 characters.");
    if (!title.trim()) return setError("Give the document a title, so you'll recognise it in answers.");
    setError("");
    setProgress(0);
    try {
      const added =
        mode === "file"
          ? await ingestApi.uploadFile(file, domain, title.trim(), setProgress)
          : await ingestApi.uploadText({ title: title.trim(), vertical: domain, content: text });
      onAdded(added);
    } catch (problem) {
      setError(errorMessage(problem, "The document couldn't be added. Please try again."));
    } finally {
      setProgress(null);
    }
    return undefined;
  };

  const tab = (id, label) => (
    <button
      type="button"
      onClick={() => setMode(id)}
      aria-pressed={mode === id}
      disabled={busy}
      data-testid={id === "file" ? "upload-tab-file" : "upload-tab-paste"}
      className={`min-h-[2.25rem] rounded-md px-3.5 text-sm font-medium ${mode === id ? "bg-surface text-primary shadow-sm" : "text-secondary hover:text-primary"}`}
    >
      {label}
    </button>
  );

  return (
    <form onSubmit={submit} className="space-y-5" data-testid="document-uploader" noValidate>
      <div className="inline-flex gap-1 rounded-lg bg-paper p-1">
        {tab("file", "Upload a file")}
        {tab("text", "Paste text")}
      </div>

      {mode === "file" ? (
        <div
          {...getRootProps()}
          data-testid="upload-dropzone"
          className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
            isDragActive ? "border-brand bg-brand/10" : "border-muted hover:border-brand"
          }`}
        >
          <input {...getInputProps()} data-testid="upload-file-input" aria-label="Choose a file" />
          {file ? (
            <p className="flex items-center justify-center gap-2.5 font-medium">
              <FileText className="h-5 w-5 shrink-0 text-brand" />
              <span className="truncate">{file.name}</span>
              <button
                type="button"
                aria-label="Remove file"
                onClick={(event) => {
                  event.stopPropagation();
                  setFile(null);
                }}
                className="icon-btn !h-8 !w-8"
                data-testid="upload-file-clear"
              >
                <X className="h-4 w-4" />
              </button>
            </p>
          ) : (
            <>
              <Upload className="mx-auto h-6 w-6 text-tertiary" />
              <p className="mt-3 font-medium">{isDragActive ? "Drop it here" : "Drop a file here, or click to choose"}</p>
              <p className="mt-1 text-sm text-tertiary">PDF, TXT or Markdown, up to {MAX_MB} MB</p>
            </>
          )}
        </div>
      ) : (
        <textarea
          data-testid="upload-text-area"
          aria-label="Document text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Paste notes, an article or a chapter"
          rows={8}
          className="field leading-relaxed"
        />
      )}

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <label className="block text-sm font-medium">
          Title
          <input
            data-testid="upload-title-input"
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="2026 travel policy"
            className="field mt-1.5 font-normal"
          />
        </label>
        <label className="block text-sm font-medium">
          Domain
          <select value={domain} onChange={(event) => setDomain(event.target.value)} className="field mt-1.5 font-normal" data-testid="upload-domain">
            {Object.entries(DOMAINS).map(([id, d]) => (
              <option key={id} value={id}>{d.label}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>}

      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className="btn btn-primary" data-testid="upload-submit-btn">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? (progress > 0 && progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : "Reading the document") : "Add to library"}
        </button>
        {onCancel && !busy && <button type="button" onClick={onCancel} className="btn btn-text">Cancel</button>}
      </div>
    </form>
  );
}
