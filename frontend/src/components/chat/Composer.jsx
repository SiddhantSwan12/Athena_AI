import { useEffect, useRef, useState } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ArrowUp, AudioLines, ChevronDown, FileAudio, ImagePlus, Mic, Paperclip, Pause, Play, Square, X, Youtube } from "lucide-react";
import { toast } from "sonner";

import { useSpeechRecognition } from "../../hooks/useSpeechRecognition";
import { useConnection } from "../../lib/ConnectionContext";
import { DOMAINS, domainLabel } from "../../lib/domains";
import { useVertical } from "../../lib/VerticalContext";
import { normalizeYouTubeUrl } from "../../lib/youtube";

const MB = 1024 * 1024;
const FILES = {
  image: {
    types: ["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"],
    max: 8,
    wrongType: "Use a PNG, JPEG, WebP, HEIC or HEIF image.",
  },
  audio: {
    types: [
      "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4",
      "audio/m4a", "audio/x-m4a", "audio/webm", "audio/ogg", "audio/aac",
    ],
    max: 4,
    wrongType: "Use an MP3, WAV, M4A, WebM, OGG or AAC recording.",
  },
};

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const itemClass =
  "flex min-h-[2.5rem] cursor-pointer select-none items-center gap-3 rounded-md px-3 text-sm outline-none data-[highlighted]:bg-paper data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50";
const menuClass = "z-50 max-h-[min(30rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-xl";

function DomainMenu() {
  const { vertical, setVertical } = useVertical();
  return (
    <Menu.Root>
      <Menu.Trigger className="btn btn-text !px-3 !font-medium" data-testid="vertical-picker" aria-label={`Domain: ${vertical ? domainLabel(vertical) : "Automatic"}`}>
        {vertical && <span className="h-2 w-2 rounded-full" style={{ background: DOMAINS[vertical].color }} />}
        <span className="max-w-[8rem] truncate">{vertical ? domainLabel(vertical) : "Any domain"}</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" align="start" sideOffset={8} className={`${menuClass} w-72`}>
          <Menu.RadioGroup value={vertical || "auto"} onValueChange={(id) => setVertical(id === "auto" ? null : id)}>
            <Menu.RadioItem value="auto" className={`${itemClass} data-[state=checked]:font-semibold`} data-testid="vertical-tab-auto">
              <span className="h-2 w-2 rounded-full border border-muted" />
              Any domain
              <span className="ml-auto text-xs font-normal text-tertiary">Athena decides</span>
            </Menu.RadioItem>
            {Object.entries(DOMAINS).map(([id, domain]) => (
              <Menu.RadioItem key={id} value={id} className={`${itemClass} data-[state=checked]:font-semibold`} data-testid={`vertical-tab-${id}`}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: domain.color }} />
                {domain.label}
                <span className="ml-auto truncate text-xs font-normal text-tertiary">{domain.description}</span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AttachMenu({ disabled, features, onPick }) {
  const off = <span className="ml-auto text-xs text-tertiary">Off on this server</span>;
  const media = features.media !== false;
  const speech = features.speech !== false;
  return (
    <Menu.Root>
      <Menu.Trigger disabled={disabled} className="icon-btn" aria-label="Attach an image, recording or video" title="Attach" data-testid="chat-attach-btn">
        <Paperclip className="h-[18px] w-[18px]" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" align="start" sideOffset={8} className={`${menuClass} w-64`}>
          <Menu.Item disabled={!media} onSelect={() => onPick("image")} className={itemClass} data-testid="chat-image-btn">
            <ImagePlus className="h-4 w-4" /> Image {!media && off}
          </Menu.Item>
          <Menu.Item disabled={!speech} onSelect={() => onPick("audio")} className={itemClass} data-testid="chat-audio-btn">
            <FileAudio className="h-4 w-4" /> Recording {!speech && off}
          </Menu.Item>
          <Menu.Item disabled={!media} onSelect={() => onPick("youtube")} className={itemClass} data-testid="chat-youtube-btn">
            <Youtube className="h-4 w-4" /> YouTube link {!media && off}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AttachmentPreview({ attachment, onRemove }) {
  const { kind, value } = attachment;
  const picture = kind === "image" ? value.previewUrl : kind === "youtube" ? value.thumbnailUrl : null;
  return (
    <div className="mb-2 flex items-center gap-3 rounded-lg bg-paper p-2" data-testid={`chat-${kind}-preview`}>
      {picture ? (
        <img src={picture} alt="" className="h-12 w-16 rounded-md object-cover" />
      ) : (
        <span className="flex h-12 w-12 items-center justify-center rounded-md bg-surface text-secondary">
          <FileAudio className="h-5 w-5" />
        </span>
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">{kind === "youtube" ? value.url : value.file.name}</p>
        <p className="text-xs text-tertiary">
          {kind === "youtube" ? "Public video: sound and picture are analysed" : `${(value.file.size / MB).toFixed(1)} MB`}
        </p>
      </div>
      <button type="button" onClick={onRemove} aria-label="Remove attachment" className="icon-btn">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function YouTubeField({ onAttach, onCancel }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const attach = () => {
    try {
      onAttach(normalizeYouTubeUrl(draft));
    } catch (problem) {
      setError(problem.message);
    }
  };
  return (
    <div className="mb-2 rounded-lg bg-paper p-2">
      <div className="flex gap-2">
        <input
          type="url"
          autoFocus
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              attach();
            }
            if (event.key === "Escape") onCancel();
          }}
          aria-label="YouTube link"
          aria-invalid={Boolean(error)}
          placeholder="Paste a YouTube link"
          className="field min-w-0 flex-1"
          data-testid="chat-youtube-url-input"
        />
        <button type="button" onClick={attach} className="btn btn-primary">Add</button>
        <button type="button" onClick={onCancel} aria-label="Cancel" className="icon-btn"><X className="h-4 w-4" /></button>
      </div>
      {error && <p role="alert" className="mt-1.5 px-1 text-sm" style={{ color: "var(--bad)" }}>{error}</p>}
    </div>
  );
}

const SPEECH_STATUS = {
  connecting: "Connecting voice input",
  listening: "Voice input is listening",
  paused: "Voice input is paused",
  stopping: "Finishing voice transcription",
  "permission-denied": "Microphone permission denied",
  error: "Voice input failed",
};

/** The question box: text, one attachment, voice input and the domain. */
export default function Composer({ value, onChange, attachment, onAttachmentChange, onSend, onStop, isLoading }) {
  const { features } = useConnection();
  const [askingForLink, setAskingForLink] = useState(false);
  const box = useRef(null);
  const inputs = { image: useRef(null), audio: useRef(null) };
  const speech = useSpeechRecognition({ value, onChange });
  const recording = speech.isListening || speech.isPaused;
  const speaking = recording || speech.isBusy;
  const canSend = !isLoading && !speaking && Boolean(value.trim() || attachment);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  useEffect(() => {
    if (speech.error) toast.error(speech.error);
  }, [speech.error]);

  const pick = (kind) => {
    if (kind === "youtube") setAskingForLink(true);
    else inputs[kind].current?.click();
  };

  const select = async (kind, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const rule = FILES[kind];
    if (!rule.types.includes(file.type)) {
      toast.error(rule.wrongType);
      return;
    }
    if (file.size > rule.max * MB) {
      toast.error(`That file is too large. The limit is ${rule.max} MB.`);
      return;
    }
    try {
      const previewUrl = kind === "image" ? await readAsDataUrl(file) : URL.createObjectURL(file);
      onAttachmentChange({ kind, value: { file, previewUrl } });
    } catch {
      toast.error("That file couldn't be opened.");
    }
  };

  const remove = () => {
    if (attachment?.kind === "audio") URL.revokeObjectURL(attachment.value.previewUrl);
    onAttachmentChange(null);
  };

  return (
    <div className="rounded-2xl border border-muted bg-surface p-2 shadow-sm focus-within:border-brand" data-testid="chat-input-wrapper">
      {attachment && <AttachmentPreview attachment={attachment} onRemove={remove} />}
      {askingForLink && !attachment && (
        <YouTubeField
          onCancel={() => setAskingForLink(false)}
          onAttach={(video) => {
            onAttachmentChange({ kind: "youtube", value: video });
            setAskingForLink(false);
          }}
        />
      )}
      <textarea
        ref={box}
        data-testid="chat-input"
        aria-label="Your question"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (canSend) onSend();
        }}
        readOnly={speaking}
        maxLength={4000}
        rows={1}
        placeholder={attachment ? "What do you want to know about it?" : "Ask a question"}
        className="block w-full resize-none bg-transparent px-2.5 py-2 text-base leading-relaxed !outline-none placeholder:text-tertiary"
      />
      {Object.keys(inputs).map((kind) => (
        <input
          key={kind}
          ref={inputs[kind]}
          type="file"
          accept={FILES[kind].types.join(",")}
          onChange={(event) => select(kind, event)}
          className="hidden"
          data-testid={`chat-${kind}-input`}
        />
      ))}
      <div className="flex items-center gap-1">
        <AttachMenu disabled={Boolean(attachment) || speaking || isLoading} features={features} onPick={pick} />
        <DomainMenu />
        <span className="flex-1" />
        {recording && (
          <button
            type="button"
            onClick={speech.isPaused ? speech.resume : speech.pause}
            aria-label={speech.isPaused ? "Resume voice input" : "Pause voice input"}
            data-testid="chat-voice-pause-btn"
            className="icon-btn"
          >
            {speech.isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
        )}
        {speaking && (
          <button type="button" onClick={speech.cancel} aria-label="Cancel voice input" data-testid="chat-voice-cancel-btn" className="icon-btn">
            <X className="h-4 w-4" />
          </button>
        )}
        {features.speech !== false && speech.status !== "unsupported" && (
          <button
            type="button"
            onClick={recording ? speech.stop : speech.start}
            disabled={speech.isBusy || isLoading}
            aria-label={recording ? "Finish voice input" : "Speak your question"}
            title={recording ? "Finish voice input" : "Speak your question"}
            aria-pressed={recording}
            data-testid="chat-voice-btn"
            className={`icon-btn ${recording ? "!bg-brand !text-brand-ink" : ""}`}
          >
            {speech.isListening ? (
              <AudioLines className="h-[18px] w-[18px]" style={{ transform: `scale(${1 + speech.audioLevel * 0.35})` }} />
            ) : (
              <Mic className={`h-[18px] w-[18px] ${speech.isBusy ? "animate-pulse" : ""}`} />
            )}
          </button>
        )}
        {isLoading ? (
          <button type="button" onClick={onStop} aria-label="Stop answering" title="Stop" className="btn btn-quiet !w-10 !px-0" data-testid="chat-stop-btn">
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button type="button" onClick={onSend} disabled={!canSend} aria-label="Send" title="Send" className="btn btn-primary !w-10 !px-0" data-testid="chat-send-btn">
            <ArrowUp className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      <span className="sr-only" aria-live="polite">{SPEECH_STATUS[speech.status]}</span>
    </div>
  );
}
