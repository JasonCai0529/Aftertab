import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

interface Request {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

/**
 * A promise-based replacement for window.confirm():
 *   const [confirm, dialog] = useConfirm();
 *   if (await confirm({ title, confirmLabel })) ...
 *   return <>{dialog}...</>
 */
export function useConfirm() {
  const [request, setRequest] = useState<Request | null>(null);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (request && el && !el.open) el.showModal();
  }, [request]);

  const confirm = useCallback(
    (options: Omit<Request, "resolve">) => new Promise<boolean>((resolve) => setRequest({ ...options, resolve })),
    []
  );

  const close = (ok: boolean) => {
    request?.resolve(ok);
    ref.current?.close();
    setRequest(null);
  };

  const dialog = request ? (
    <dialog ref={ref} className="dialog" onCancel={() => close(false)} aria-labelledby="dialog-title">
      <h2 id="dialog-title">{request.title}</h2>
      {request.body && <div className="dialog-body">{request.body}</div>}
      <div className="dialog-actions">
        <button className="button" onClick={() => close(false)} autoFocus>
          Cancel
        </button>
        <button className={`button ${request.danger ? "danger" : "primary"}`} onClick={() => close(true)}>
          {request.confirmLabel}
        </button>
      </div>
    </dialog>
  ) : null;

  return [confirm, dialog] as const;
}
