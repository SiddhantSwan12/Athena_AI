import * as Dialog from "@radix-ui/react-dialog";

/** Ask before something that cannot be undone. Open while `item` is set. */
export default function ConfirmDialog({ item, title, body, action, busy, onConfirm, onClose }) {
  return (
    <Dialog.Root open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-6 shadow-2xl"
          data-testid="confirm-dialog"
        >
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-secondary">{body}</Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close className="btn btn-quiet">Keep it</Dialog.Close>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={onConfirm} data-testid="confirm-action">
              {action}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
