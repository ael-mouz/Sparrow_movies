import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/** A native dialog: focus is trapped, Escape and the backdrop close it. */
export function Modal({ title, onClose, children, closeLabel }: { title: string; onClose: () => void; children: ReactNode; closeLabel: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] animate-[rise_.22s_var(--ease-out-soft)] rounded-3xl bg-dusk p-0 text-paper shadow-2xl ring-1 ring-line backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="p-6 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id="modal-title" className="font-display text-2xl font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="btn btn-sm btn-quiet -mr-2 -mt-1 px-2">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
