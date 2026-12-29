import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { FileSearch, Library, LogOut, Menu, MessageSquarePlus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "../../hooks/useAuth";
import { convosApi } from "../../lib/api";
import { useConnection } from "../../lib/ConnectionContext";
import { errorMessage } from "../../lib/errors";
import { Brand, ThemeToggle } from "../ui/Brand";
import ConfirmDialog from "../ui/ConfirmDialog";
import ConnectionNotice from "../ui/ConnectionNotice";

const DAY = 86_400_000;

export function groupByAge(items, now = new Date()) {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const groups = { Today: [], Yesterday: [], "Last 7 days": [], Earlier: [] };
  for (const item of items) {
    const time = new Date(item.updated_at).getTime();
    if (time >= today) groups.Today.push(item);
    else if (time >= today - DAY) groups.Yesterday.push(item);
    else if (time >= today - 7 * DAY) groups["Last 7 days"].push(item);
    else groups.Earlier.push(item);
  }
  return Object.entries(groups).filter(([, list]) => list.length);
}

function Conversations({ version }) {
  const { status } = useConnection();
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [doomed, setDoomed] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    convosApi
      .list()
      .then((list) => live && setItems(list))
      .catch(() => {}); // the connection notice already says why
    return () => {
      live = false;
    };
  }, [version, status]);

  const remove = async () => {
    setBusy(true);
    try {
      await convosApi.remove(doomed.id);
      setItems((all) => all.filter((c) => c.id !== doomed.id));
      if (doomed.id === conversationId) navigate("/chat", { replace: true });
      setDoomed(null);
    } catch (error) {
      toast.error(errorMessage(error, "That chat couldn't be deleted."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="-mx-1 flex-1 overflow-y-auto px-1" data-testid="conversation-list">
      {items?.length === 0 && <p className="px-3 text-sm text-tertiary">Your chats will be listed here.</p>}
      {groupByAge(items || []).map(([name, list]) => (
        <section key={name} className="mb-4">
          <h2 className="px-3 pb-1 text-xs font-semibold text-tertiary">{name}</h2>
          {list.map((c) => (
            <div key={c.id} className="group relative" data-testid={`conversation-item-${c.id}`}>
              <NavLink
                to={`/chat/${c.id}`}
                className={({ isActive }) =>
                  `block truncate rounded-lg py-2 pl-3 pr-10 text-sm ${
                    isActive ? "bg-surface font-medium text-primary" : "text-secondary hover:bg-surface/60 hover:text-primary"
                  }`
                }
              >
                {c.title}
              </NavLink>
              <button
                type="button"
                onClick={() => setDoomed(c)}
                aria-label={`Delete chat: ${c.title}`}
                data-testid={`conversation-delete-${c.id}`}
                className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-tertiary hover:text-primary focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </section>
      ))}
      <ConfirmDialog
        item={doomed}
        title="Delete this chat?"
        body={`“${doomed?.title}” and its answers will be gone for good. Your documents stay.`}
        action="Delete chat"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDoomed(null)}
      />
    </div>
  );
}

const navClass = ({ isActive }) =>
  `flex min-h-[2.5rem] items-center gap-3 rounded-lg px-3 text-sm font-medium ${
    isActive ? "bg-surface text-primary" : "text-secondary hover:bg-surface/60 hover:text-primary"
  }`;

function Sidebar({ version, onNew }) {
  const { user, logout } = useAuth();
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="flex h-10 items-center justify-between pl-2">
        <Brand />
        <ThemeToggle />
      </div>
      <Link to="/chat" onClick={onNew} className="btn btn-primary w-full" data-testid="new-chat-btn">
        <MessageSquarePlus className="h-4 w-4" />
        New chat
      </Link>
      <nav className="space-y-0.5" aria-label="Main">
        <NavLink to="/library" className={navClass} data-testid="nav-library">
          <Library className="h-4 w-4" /> Library
        </NavLink>
        <NavLink to="/investigations" className={navClass} data-testid="nav-investigations">
          <FileSearch className="h-4 w-4" /> Fact-check reports
        </NavLink>
      </nav>
      <Conversations version={version} />
      <div className="border-t border-border pt-3">
        {user?.guest && (
          <p className="mb-2 rounded-lg bg-surface px-3 py-2.5 text-xs leading-relaxed text-secondary">
            You're a guest. Your chats and files are deleted after 24 hours.{" "}
            <Link to="/signup" className="link">Create an account</Link> to start one that lasts.
          </p>
        )}
        <div className="flex items-center justify-between gap-2 pl-3">
          <span className="min-w-0 truncate text-sm text-secondary" title={user?.guest ? undefined : user?.email}>
            {user?.name}
          </span>
          <button type="button" onClick={logout} aria-label="Sign out" title="Sign out" className="icon-btn" data-testid="logout-btn">
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The frame of every signed-in page: a sidebar on wide screens, a drawer on phones.
 * Raise `version` to reload the list of chats.
 */
export default function AppShell({ children, title, version = 0, onNew, testid }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.title = title ? `${title} · Athena` : "Athena";
  }, [title]);

  const startNew = () => {
    setOpen(false);
    onNew?.();
  };

  return (
    <div className="flex h-[100dvh] bg-void print:block print:h-auto">
      <aside className="hidden w-64 shrink-0 border-r border-border bg-paper md:block print:hidden" data-testid="sidebar">
        <Sidebar version={version} onNew={startNew} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border bg-void px-2 md:hidden print:hidden">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger className="icon-btn" aria-label="Open menu" data-testid="open-menu">
              <Menu className="h-5 w-5" />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 md:hidden" />
              <Dialog.Content
                aria-describedby={undefined}
                className="fixed inset-y-0 left-0 z-50 w-[min(20rem,86vw)] bg-paper shadow-2xl md:hidden"
                data-testid="menu-drawer"
              >
                <Dialog.Title className="sr-only">Menu</Dialog.Title>
                <Sidebar version={version} onNew={startNew} />
                <Dialog.Close className="icon-btn absolute -right-11 top-3 bg-surface" aria-label="Close menu">
                  <X className="h-5 w-5" />
                </Dialog.Close>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
          <Link to="/chat" onClick={startNew} className="icon-btn" aria-label="New chat">
            <MessageSquarePlus className="h-5 w-5" />
          </Link>
        </header>
        <ConnectionNotice className="border-b print:hidden" />
        <main className="relative flex min-h-0 flex-1 flex-col" data-testid={testid}>
          {children}
        </main>
      </div>
    </div>
  );
}
