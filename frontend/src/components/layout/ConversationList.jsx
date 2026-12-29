import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ACCENT_MAP, labelFor } from "../../lib/VerticalContext";
import { convosApi } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import { useConnection } from "../../lib/ConnectionContext";
import ConfirmDialog from "../ui/ConfirmDialog";
import LoadError from "../ui/LoadError";

/** Saved conversations, for the desktop rail and the phone menu. */
export default function ConversationList({ currentId, refreshKey, onSelect, onDelete }) {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [doomed, setDoomed] = useState(null);
  const { usable } = useConnection();

  const load = useCallback(
    () =>
      convosApi
        .list()
        .then((data) => {
          setItems(data);
          setFailed(false);
        })
        .catch(() => setFailed(true)),
    []
  );
  // Also when the server comes back.
  useEffect(() => {
    if (usable) load();
  }, [load, refreshKey, usable]);

  const remove = async () => {
    const { id } = doomed;
    setDoomed(null);
    try {
      await convosApi.remove(id);
      setItems((prev) => prev.filter((c) => c.id !== id));
      onDelete?.(id);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't delete that conversation"));
    }
  };

  return (
    <div data-testid="conversation-list">
      {!items && failed && (
        <LoadError onRetry={load} className="px-3 py-2">
          Couldn&apos;t load your conversations.
        </LoadError>
      )}
      {items?.length === 0 && (
        <p className="px-3 py-2 text-[11px] font-mono text-tertiary">No conversations yet.</p>
      )}
      {items?.map((c) => {
        const isActive = currentId === c.id;
        const a = ACCENT_MAP[c.vertical]?.accent || "#6366F1";
        return (
          <div
            key={c.id}
            className={`flex items-start rounded-lg group transition-all mb-0.5 focus-within:ring-1 focus-within:ring-muted ${
              isActive ? "bg-surface" : "hover:bg-surface/60"
            }`}
          >
            <button
              type="button"
              data-testid={`conversation-item-${c.id}`}
              aria-current={isActive || undefined}
              onClick={() => onSelect?.(c.id)}
              className="flex-1 min-w-0 text-left pl-2.5 py-2 focus:outline-none"
            >
              <span className="flex items-center gap-2">
                <span className="w-1 h-1 rounded-full shrink-0" style={{ background: a }} />
                <span
                  className={`flex-1 truncate text-xs ${
                    isActive ? "text-primary" : "text-secondary group-hover:text-primary"
                  }`}
                >
                  {c.title}
                </span>
              </span>
              <span className="block ml-3 mt-0.5 text-[10px] font-mono text-tertiary">
                {labelFor(c.vertical).toLowerCase()}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDoomed(c)}
              data-testid={`conversation-delete-${c.id}`}
              className="md:opacity-0 group-hover:opacity-100 focus:opacity-100 text-tertiary hover:text-red-400 transition-opacity p-2.5"
              aria-label={`Delete conversation: ${c.title}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        );
      })}
      <ConfirmDialog
        open={Boolean(doomed)}
        title="Delete this conversation?"
        body={`“${doomed?.title}” will be gone for good.`}
        action="Delete"
        onConfirm={remove}
        onClose={() => setDoomed(null)}
      />
    </div>
  );
}
