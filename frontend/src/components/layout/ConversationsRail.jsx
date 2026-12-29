import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Plus, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import ConversationList from "./ConversationList";

export default function ConversationsRail({
  currentId,
  refreshKey,
  onSelect,
  onNew,
  onDelete,
}) {
  const [open, setOpen] = useState(true);
  const nav = useNavigate();

  return (
    <motion.aside
      data-testid="sidebar"
      animate={{ width: open ? 248 : 52 }}
      transition={{ type: "spring", stiffness: 280, damping: 30 }}
      className="hidden md:flex flex-col shrink-0 h-full bg-void border-r border-border overflow-hidden relative"
    >
      {/* Header row — toggle always present */}
      <div className="h-[57px] px-3 flex items-center justify-between border-b border-border shrink-0">
        <AnimatePresence>
          {open && (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="text-[10px] uppercase tracking-[0.22em] font-mono text-tertiary px-1"
            >
              Conversations
            </motion.span>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-1">
          {open && (
            <button
              onClick={() => { onNew?.(); nav("/chat"); }}
              data-testid="new-chat-btn"
              className="w-7 h-7 rounded-md bg-surface hover:bg-border border border-border flex items-center justify-center text-tertiary hover:text-primary transition-all"
              title="New chat"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => setOpen((o) => !o)}
            data-testid="rail-toggle"
            className="w-7 h-7 rounded-md hover:bg-surface flex items-center justify-center text-tertiary hover:text-primary transition-all"
            aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
            title={open ? "Collapse" : "Expand"}
          >
            {open ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex-1 overflow-y-auto px-2 py-2"
          >
            <ConversationList
              currentId={currentId}
              refreshKey={refreshKey}
              onSelect={onSelect}
              onDelete={onDelete}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.aside>
  );
}
