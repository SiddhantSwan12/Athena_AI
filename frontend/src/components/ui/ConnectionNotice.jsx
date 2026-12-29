import { CloudOff, Loader2 } from "lucide-react";
import { useConnection } from "../../lib/ConnectionContext";

const DATABASE = {
  title: "Athena's database isn't answering",
  body: "Signing in and saved chats won't work until it is back.",
};

const NOTICES = {
  waking: {
    title: "Waking the server up",
    body: "It sleeps when nobody is using it. This takes a few seconds.",
  },
  offline: { title: "You're offline", body: "Athena will reconnect when your network is back." },
  unreachable: { title: "Athena's server isn't answering", body: "What you've typed is kept." },
  not_configured: {
    title: "This server isn't fully set up",
    body: "Its owner needs to add the missing settings before anyone can sign in.",
  },
  address_not_found: DATABASE,
  login_rejected: DATABASE,
  no_response: DATABASE,
};

/** Says what is wrong with the connection. Renders nothing while all is well. */
export default function ConnectionNotice({ className = "" }) {
  const { status, problem, checking, retry } = useConnection();
  const notice = NOTICES[status === "degraded" ? problem || "no_response" : status];
  if (!notice) return null;
  const waking = status === "waking";
  return (
    <div
      role="status"
      data-testid="connection-notice"
      data-status={status}
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-border bg-paper px-4 py-2.5 text-sm ${className}`}
    >
      {waking ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" />
      ) : (
        <CloudOff className="h-4 w-4 shrink-0" style={{ color: "var(--warn)" }} />
      )}
      <p className="min-w-0 flex-1 basis-56">
        <strong className="font-semibold">{notice.title}.</strong>{" "}
        <span className="text-secondary">{notice.body}</span>
      </p>
      {!waking && (
        <button type="button" onClick={retry} disabled={checking} className="link disabled:opacity-60" data-testid="connection-retry">
          {checking ? "Checking…" : "Check again"}
        </button>
      )}
    </div>
  );
}
