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
  unreachable: { title: "Athena's server isn't answering", body: "It will reconnect by itself." },
  not_configured: {
    title: "This server isn't fully set up",
    body: "Its owner needs to add the missing settings before anyone can sign in.",
  },
  address_not_found: DATABASE,
  login_rejected: DATABASE,
  no_response: DATABASE,
};

/** Says what is wrong with the connection. Renders nothing while all is well. */
export default function ConnectionNotice({ className = "border-b" }) {
  const { status, problem, checking, retry } = useConnection();
  const notice = NOTICES[status === "degraded" ? problem || "no_response" : status];
  if (!notice) return null;
  const waking = status === "waking";
  const Icon = waking ? Loader2 : CloudOff;
  return (
    <div
      role="status"
      data-testid="connection-notice"
      data-status={status}
      className={`relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-education/30 bg-paper px-5 sm:px-6 py-2.5 text-xs ${className}`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 text-education ${waking ? "animate-spin" : ""}`} />
      <p className="flex-1 min-w-0 basis-52 leading-relaxed text-secondary">
        <span className="font-medium text-primary">{notice.title}.</span> {notice.body}
      </p>
      {!waking && (
        <button
          type="button"
          onClick={retry}
          disabled={checking}
          data-testid="connection-retry"
          className="font-mono text-[11px] text-primary link-line disabled:opacity-60"
        >
          {checking ? "checking…" : "check again"}
        </button>
      )}
    </div>
  );
}
