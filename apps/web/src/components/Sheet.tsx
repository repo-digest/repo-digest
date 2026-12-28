// A parchment sheet that rises over the page for one task. Modal, so the page behind it waits.
import { useEffect, useRef, type ReactNode } from 'react';

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  /** Escape or the phone's back gesture. The parent takes the sheet away. */
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="sheet verdicts"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A browser may close it without asking. The check skips the close of an effect that runs twice.
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
