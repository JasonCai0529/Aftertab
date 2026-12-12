import { useEffect, useRef, useState } from "react";

/** Bank exports: read on the device by the import page. */
export function isBankFile(file: File): boolean {
  return /\.(csv|ofx|qfx|qbo|tsv|txt)$/i.test(file.name) || file.type === "text/csv";
}

/**
 * Lets a file be dropped anywhere on the page. `dragging` is true while one is held over it.
 * Only files count: dragging text or a link around the page doesn't trigger it.
 */
export function useFileDrop(onDrop: (file: File) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const handler = useRef(onDrop);
  handler.current = onDrop;

  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) handler.current(file);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  return dragging;
}

/** Shown over the whole page while a file is held over it. */
export function DropOverlay({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-slot">
        <SourceIcon name="drop" />
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
    </div>
  );
}

const SOURCE_ICONS = {
  scan: "M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8.5 7.5h7v9l-1.2-.8-1.2.8-1.1-.8-1.2.8-1.1-.8-1.2.8zM10.5 10.5h3M10.5 13h3",
  bank: "M3.5 9.5 12 4.5l8.5 5M5 9.5h14M6.5 10v7M10 10v7M14 10v7M17.5 10v7M4 19.5h16",
  tap: "M9.5 20.5h-1a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v3M14.5 12.2a3.5 3.5 0 0 1 0 4.6M17 10.4a6 6 0 0 1 0 8.2M19.5 8.6a8.6 8.6 0 0 1 0 11.8M11 17.5h.5",
  drop: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 16.5v2a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-2",
  file: "M7 3.5h7l4 4v13H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1ZM13.5 3.5v4.5H18M9 12h6M9 15.5h6",
  alert: "M12 8v5M12 16.5v.5M10.3 4.3 3.2 17a2 2 0 0 0 1.7 3h14.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z",
} as const;

export type SourceIconName = keyof typeof SOURCE_ICONS;

/** Line icons for the ways to start a bill. */
export function SourceIcon({ name }: { name: SourceIconName }) {
  return (
    <svg className="source-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={SOURCE_ICONS[name]} />
    </svg>
  );
}
