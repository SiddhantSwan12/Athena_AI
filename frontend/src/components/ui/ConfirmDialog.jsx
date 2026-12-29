import * as Dialog from "@radix-ui/react-dialog";

/** Ask before something that cannot be undone. */
export default function ConfirmDialog({ open, title, body, action, onConfirm, onClose }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content
          data-testid="confirm-dialog"
          className="fixed left-1/2 top-1/2 z-50 w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface p-6 text-primary outline-none"
        >
          <Dialog.Title className="font-display text-2xl tracking-tight">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-secondary break-words">
            {body}
          </Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close className="px-4 py-2 rounded-xl border border-border text-xs font-medium text-secondary hover:text-primary transition-colors">
              Keep it
            </Dialog.Close>
            <button
              type="button"
              onClick={onConfirm}
              data-testid="confirm-action"
              className="px-4 py-2 rounded-xl border border-red-400/50 text-xs font-medium text-red-400 hover:bg-red-400/10 transition-colors"
            >
              {action}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
