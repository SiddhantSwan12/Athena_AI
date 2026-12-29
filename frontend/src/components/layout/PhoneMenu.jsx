import { useState } from "react";
import { NavLink } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";

/** The page links, and on the chat page the conversations, for narrow screens.
    From `md` up the conversations have their own rail. */
export default function PhoneMenu({ links, children }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="lg:hidden -ml-1.5 w-9 h-9 flex items-center justify-center rounded-lg text-tertiary hover:text-primary transition-colors"
        aria-label="Open menu"
        data-testid="open-menu"
      >
        <Menu className="w-4 h-4" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content
          aria-describedby={undefined}
          data-testid="phone-menu"
          className="lg:hidden fixed inset-y-0 left-0 z-50 w-[min(18rem,85vw)] flex flex-col bg-void border-r border-border text-primary outline-none"
        >
          <div className="h-[57px] px-4 flex items-center justify-between border-b border-border shrink-0">
            <Dialog.Title className="text-[10px] uppercase tracking-[0.22em] font-mono text-tertiary">
              Menu
            </Dialog.Title>
            <Dialog.Close
              className="w-9 h-9 flex items-center justify-center rounded-lg text-tertiary hover:text-primary"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </Dialog.Close>
          </div>
          <nav className="p-2 border-b border-border shrink-0">
            {links.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={close}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                    isActive ? "text-primary bg-surface" : "text-secondary hover:text-primary"
                  }`
                }
              >
                <Icon className="w-4 h-4" />
                {label}
              </NavLink>
            ))}
          </nav>
          {children && <div className="md:hidden flex-1 overflow-y-auto p-2">{children(close)}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
