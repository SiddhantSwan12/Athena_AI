import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { chatApi } from "../lib/api";
import { errorMessage } from "../lib/errors";

const DEFAULT_QUESTION = {
  youtube: "Analyze this YouTube video.",
  audio: "Analyze this audio recording.",
  image: "Analyze this image.",
};

// Show at least 3 characters a frame, and more when the network is ahead.
const charactersThisFrame = (backlog) => Math.min(backlog, 24, Math.max(3, Math.ceil(backlog / 24)));

const showAtOnce = () =>
  document.hidden || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Reveals text smoothly. Frames stop in a hidden tab, so there it is shown at once. */
function createReveal(onText) {
  let shown = "";
  let pending = "";
  let frame = null;
  let finished = null;

  const step = () => {
    frame = null;
    const count = showAtOnce() ? pending.length : charactersThisFrame(pending.length);
    shown += pending.slice(0, count);
    pending = pending.slice(count);
    onText(shown);
    if (pending) schedule();
    else finished?.();
  };
  const schedule = () => {
    if (showAtOnce()) step();
    else if (frame === null) frame = requestAnimationFrame(step);
  };
  const onVisibility = () => {
    if (document.hidden && pending) {
      cancelAnimationFrame(frame);
      step();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  return {
    add(text) {
      pending += text || "";
      if (pending) schedule();
    },
    drain: () => (pending ? new Promise((resolve) => (finished = resolve)) : Promise.resolve()),
    stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
      return shown + pending;
    },
  };
}

function describeAttachment(attachment) {
  if (!attachment) return [];
  const { kind, value } = attachment;
  if (kind === "youtube") {
    return [
      {
        type: "youtube",
        video_id: value.videoId,
        url: value.url,
        embed_url: value.embedUrl,
        thumbnail_url: value.thumbnailUrl,
      },
    ];
  }
  return [
    { type: kind, name: value.file.name, mime_type: value.file.type, preview_url: value.previewUrl },
  ];
}

/** Add what the analysis found (a transcript, video details) to the question's attachment. */
function withFindings(attachments, found) {
  return attachments.map((item) => ({
    ...item,
    ...(found.transcript && {
      transcript: found.transcript,
      language_code: found.language_code,
      duration_seconds: found.duration_seconds,
    }),
    ...(found.video || {}),
    ...(found.authenticity && { authenticity: found.authenticity }),
  }));
}

export function useChat() {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const controller = useRef(null);

  const patch = useCallback((id, change) => {
    setMessages((all) => all.map((m) => (m.id === id ? { ...m, ...change(m) } : m)));
  }, []);

  /**
   * Ask a question. `attachment` is {kind, value} or null.
   * Resolves to the conversation id, or null when it failed or was stopped.
   */
  const send = useCallback(
    async ({ query, vertical, attachment = null }) => {
      const request = { query, vertical, attachment };
      const question = {
        id: uuidv4(),
        role: "user",
        content: query.trim() || DEFAULT_QUESTION[attachment?.kind],
        timestamp: new Date().toISOString(),
        attachments: describeAttachment(attachment),
        request,
      };
      const answerId = uuidv4();
      const abort = new AbortController();
      controller.current?.abort();
      controller.current = abort;

      setMessages((all) => [...all.filter((m) => !m.error), question]);
      setIsLoading(true);
      setProgress({ stage: "starting", label: "Sending your question" });

      const reveal = createReveal((content) => patch(answerId, () => ({ content })));
      let streamed = "";
      try {
        const final = await chatApi.stream(
          { query: question.content, vertical, conversation_id: conversationId || undefined },
          {
            onProgress: setProgress,
            onMeta: (meta) => {
              if (question.attachments.length) {
                patch(question.id, (m) => ({ attachments: withFindings(m.attachments, meta) }));
              }
              setMessages((all) => [
                ...all,
                {
                  id: answerId,
                  role: "assistant",
                  content: "",
                  vertical: meta.vertical,
                  sources: meta.sources || [],
                  web_sources: meta.web_sources || [],
                  video: meta.video || null,
                  authenticity: meta.authenticity || null,
                  investigation: meta.investigation || null,
                  timestamp: new Date().toISOString(),
                  isStreaming: true,
                },
              ]);
            },
            onToken: ({ text }) => {
              streamed += text || "";
              reveal.add(text);
            },
          },
          attachment &&
            (attachment.kind === "youtube"
              ? { kind: "youtube", url: attachment.value.url }
              : { kind: attachment.kind, file: attachment.value.file }),
          abort.signal
        );

        if (final.answer?.startsWith(streamed)) reveal.add(final.answer.slice(streamed.length));
        await reveal.drain();
        if (controller.current !== abort) return null; // another chat was opened
        patch(answerId, (m) => ({
          content: final.answer || streamed,
          vertical: final.vertical || m.vertical,
          sources: final.sources || m.sources,
          web_sources: final.web_sources || m.web_sources,
          video: final.video || m.video,
          authenticity: final.authenticity || m.authenticity,
          investigation: final.investigation || m.investigation,
          isStreaming: false,
        }));
        setConversationId(final.conversation_id);
        return final.conversation_id;
      } catch (error) {
        const stopped = error?.name === "AbortError" || abort.signal.aborted;
        if (stopped && streamed) {
          patch(answerId, () => ({ content: streamed, isStreaming: false, stopped: true }));
        } else {
          // Keep the question on screen, so that nothing has to be typed again.
          setMessages((all) => all.filter((m) => m.id !== answerId));
          patch(question.id, () => ({
            error: stopped ? "Stopped before an answer arrived." : errorMessage(error),
          }));
        }
        return null;
      } finally {
        reveal.stop();
        if (controller.current === abort) {
          controller.current = null;
          setIsLoading(false);
          setProgress(null);
        }
      }
    },
    [conversationId, patch]
  );

  const stop = useCallback(() => controller.current?.abort(), []);

  const leave = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setIsLoading(false);
    setProgress(null);
  }, []);
  useEffect(() => () => controller.current?.abort(), []);

  const reset = useCallback(() => {
    leave();
    setMessages([]);
    setConversationId(null);
  }, [leave]);

  const hydrate = useCallback(
    (conversation) => {
      leave();
      setConversationId(conversation.id);
      setMessages((conversation.messages || []).map((m) => ({ ...m, id: m.id || uuidv4() })));
    },
    [leave]
  );

  return { messages, isLoading, progress, conversationId, send, stop, reset, hydrate };
}
