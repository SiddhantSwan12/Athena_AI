import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, FilePlus2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import Composer from "../components/chat/Composer";
import Message from "../components/chat/Message";
import AppShell from "../components/layout/AppShell";
import { DomainTag } from "../components/ui/Brand";
import { useAuth } from "../hooks/useAuth";
import { useChat } from "../hooks/useChat";
import { convosApi, ingestApi } from "../lib/api";
import { useConnection } from "../lib/ConnectionContext";
import { SAMPLE_QUESTIONS } from "../lib/samples";
import { useVertical } from "../lib/VerticalContext";

const DRAFT = "athena_draft";
const NEAR_END_PX = 120;

function Suggestion({ document, question, onPick }) {
  return (
    <button
      type="button"
      onClick={() => onPick(question)}
      data-testid={`suggestion-${document.id}`}
      className="group flex w-full flex-col gap-1 border-t border-border py-3.5 text-left last:border-b sm:flex-row sm:items-baseline sm:gap-6"
    >
      <span className="flex-1 font-medium group-hover:text-brand">{question}</span>
      <span className="flex items-center gap-2 text-sm text-tertiary">
        <DomainTag id={document.vertical} />
      </span>
    </button>
  );
}

function Welcome({ onPick }) {
  const { user } = useAuth();
  const { status } = useConnection();
  const [own, setOwn] = useState([]);
  const [shared, setShared] = useState([]);

  useEffect(() => {
    let live = true;
    ingestApi.listDocuments().then((list) => live && setOwn(list)).catch(() => {});
    ingestApi.listShared().then((list) => live && setShared(list)).catch(() => {});
    return () => {
      live = false;
    };
  }, [status]);

  const mine = own.slice(0, 2).map((d) => ({ document: d, question: `What are the main points of “${d.title}”?` }));
  const samples = shared
    .filter((d) => SAMPLE_QUESTIONS[d.title])
    .map((d) => ({ document: d, question: SAMPLE_QUESTIONS[d.title] }));
  const suggestions = [...mine, ...samples].slice(0, 5);

  return (
    <div className="mx-auto w-full max-w-3xl py-10 sm:py-16" data-testid="empty-state">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">What do you want to know{user?.guest || !user?.name ? "" : `, ${user.name.split(" ")[0]}`}?</h1>
      <p className="mt-3 max-w-lg leading-relaxed text-secondary">
        Athena searches your documents and a small sample library, then marks the line to check in each source.
      </p>
      {suggestions.length > 0 && (
        <div className="mt-8">
          {suggestions.map((s) => (
            <Suggestion key={s.document.id} {...s} onPick={onPick} />
          ))}
        </div>
      )}
      <Link to="/library?add=1" className="btn btn-quiet mt-6" data-testid="empty-state-upload-link">
        <FilePlus2 className="h-4 w-4" />
        Add your own document
      </Link>
    </div>
  );
}

export default function ChatPage() {
  const { conversationId: routeId } = useParams();
  const { state: arrival, key: visit } = useLocation();
  const navigate = useNavigate();
  const { vertical } = useVertical();
  const { features, status } = useConnection();
  const chat = useChat();
  const { messages, isLoading, progress, conversationId, send, stop, reset, hydrate } = chat;

  const [input, setInput] = useState(() => arrival?.draft || sessionStorage.getItem(DRAFT) || "");
  const [attachment, setAttachment] = useState(null);
  const [version, setVersion] = useState(0);
  const [opening, setOpening] = useState(false);
  const [away, setAway] = useState(false); // scrolled up from the newest text
  const scroller = useRef(null);
  const following = useRef(true);
  // The conversation on screen. A finished answer changes the address to its own
  // conversation, and that must not load it again.
  const shown = useRef(null);

  useEffect(() => {
    sessionStorage.setItem(DRAFT, input);
  }, [input]);

  // Following a "New chat" or "Ask about this" link while already here.
  useEffect(() => {
    if (arrival?.draft) setInput(arrival.draft);
  }, [visit, arrival]);

  useEffect(() => {
    if (!routeId) {
      if (shown.current) reset();
      shown.current = null;
      return undefined;
    }
    if (shown.current === routeId) return undefined;
    let live = true;
    reset(); // an answer still being written belongs to the chat being left
    shown.current = null;
    setOpening(true);
    convosApi
      .get(routeId)
      .then((conversation) => {
        if (!live) return;
        shown.current = routeId;
        following.current = true;
        hydrate(conversation);
      })
      .catch((error) => {
        if (!live || error?.response?.status !== 404) return;
        toast.error("That chat no longer exists.");
        navigate("/chat", { replace: true });
      })
      .finally(() => live && setOpening(false));
    return () => {
      live = false;
    };
  }, [routeId, status, hydrate, reset, navigate]);

  const toEnd = useCallback((behavior = "auto") => {
    const el = scroller.current;
    el?.scrollTo?.({ top: el.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    if (following.current) toEnd();
  }, [messages, progress, toEnd]);

  const onScroll = () => {
    const el = scroller.current;
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END_PX;
    following.current = atEnd;
    setAway(!atEnd);
  };

  const ask = useCallback(
    async (request) => {
      following.current = true;
      setAway(false);
      const id = await send(request);
      if (!id) return;
      shown.current = id;
      setVersion((v) => v + 1);
      navigate(`/chat/${id}`, { replace: true });
    },
    [send, navigate]
  );

  const submit = () => {
    ask({ query: input.trim(), vertical: vertical || undefined, attachment });
    setInput("");
    setAttachment(null);
  };
  const retry = useCallback((message) => ask(message.request), [ask]);
  const pick = (question) => ask({ query: question, vertical: vertical || undefined });

  const startNew = () => {
    reset();
    shown.current = null;
    setInput("");
    setAttachment(null);
  };

  const title = conversationId || messages.length ? messages.find((m) => m.role === "user")?.content : "New chat";
  const waiting = isLoading && !messages.some((m) => m.isStreaming && m.content);

  return (
    <AppShell title={title?.slice(0, 60) || "Chat"} version={version} onNew={startNew}>
      <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto px-4 sm:px-8" data-testid="chat-window">
        {opening ? (
          <p className="flex items-center justify-center gap-2 py-24 text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Opening the chat
          </p>
        ) : messages.length === 0 ? (
          routeId ? null : <Welcome onPick={pick} />
        ) : (
          <div className="mx-auto max-w-3xl space-y-8 py-8 xl:max-w-5xl">
            {messages.map((m) => (
              <Message key={m.id} message={m} onRetry={retry} />
            ))}
            {waiting && (
              <p role="status" className="flex items-center gap-2.5 text-secondary" data-testid="thinking-indicator">
                <Loader2 className="h-4 w-4 animate-spin text-brand" />
                {progress?.label || "Working on it"}
              </p>
            )}
          </div>
        )}
      </div>
      <div className="relative px-3 pb-3 sm:px-8 sm:pb-5">
        {away && messages.length > 0 && (
          <button
            type="button"
            onClick={() => toEnd("smooth")}
            aria-label="Go to the newest message"
            className="absolute -top-12 left-1/2 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full border border-border bg-surface shadow-md"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}
        <div className={`mx-auto max-w-3xl ${messages.length ? "xl:max-w-5xl" : ""}`}>
          <Composer
            value={input}
            onChange={setInput}
            attachment={attachment}
            onAttachmentChange={setAttachment}
            onSend={submit}
            onStop={stop}
            isLoading={isLoading}
          />
          <p className="mt-2 px-2 text-center text-xs text-tertiary" data-testid="chat-hint">
            {features.answers === false
              ? "This server has no answer model switched on, so Athena quotes the best passages instead of writing."
              : "Athena can be wrong. Check the marked lines."}
          </p>
        </div>
      </div>
    </AppShell>
  );
}
