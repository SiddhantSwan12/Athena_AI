/** Shown in place of a list that could not be fetched, so it isn't mistaken for an empty one. */
export default function LoadError({ children, onRetry, className = "" }) {
  return (
    <div role="alert" data-testid="load-error" className={`text-xs text-secondary ${className}`}>
      <p>{children}</p>
      <button type="button" onClick={onRetry} className="mt-2 font-mono text-[11px] text-primary link-line">
        try again
      </button>
    </div>
  );
}
