// The top of the new-bill form: ways to fill it in from something you already have, and,
// once one is used, a note on where the details came from.

import { useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SourceIcon } from "./FileDrop";

export type Source =
  | { kind: "none" }
  | { kind: "link"; from: "applepay" | "link" }
  | { kind: "queue"; position: number; total: number; description?: string; canRepeatPeople: boolean }
  | { kind: "scanning"; fileName: string; preview: string | null }
  | { kind: "scanned"; fileName: string; preview: string | null; hasItems: boolean; note: string }
  | { kind: "failed"; fileName: string; message: string };

interface Props {
  source: Source;
  onFile: (file: File) => void;
  onCancelScan: () => void;
  onUndo: () => void;
  onDismiss: () => void;
  onSkip: () => void;
  onStopImport: () => void;
  onRepeatPeople: () => void;
}

const SCANNABLE = "image/*,application/pdf,.heic,.heif";

function Thumb({ preview, scanning }: { preview: string | null; scanning?: boolean }) {
  return (
    <span className={`source-thumb${scanning ? " is-scanning" : ""}`} aria-hidden="true">
      {preview ? <img src={preview} alt="" /> : <SourceIcon name="file" />}
      {scanning && <span className="scan-beam" />}
    </span>
  );
}

export function BillSource(props: Props) {
  const { source } = props;
  const input = useRef<HTMLInputElement>(null);
  const pick = () => input.current?.click();

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept={SCANNABLE}
      hidden
      data-testid="scan-input"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = ""; // so picking the same file again still counts
        if (file) props.onFile(file);
      }}
    />
  );

  if (source.kind === "none") {
    return (
      <div className="sources">
        <div className="source-tiles">
          <button type="button" className="source-tile" onClick={pick}>
            <SourceIcon name="scan" />
            <span className="source-title">Scan a receipt</span>
            <span className="source-sub">Photo, screenshot or PDF</span>
          </button>
          <Link className="source-tile" to="/new/import">
            <SourceIcon name="bank" />
            <span className="source-title">Import from your bank</span>
            <span className="source-sub">CSV, OFX or QFX file</span>
          </Link>
          <Link className="source-tile" to="/new/apple-pay">
            <SourceIcon name="tap" />
            <span className="source-title">After Apple Pay</span>
            <span className="source-sub">Get asked when you pay</span>
          </Link>
        </div>
        {fileInput}
        <p className="tear" aria-hidden="true">
          <span>or type it in</span>
        </p>
      </div>
    );
  }

  let body: ReactNode;
  if (source.kind === "scanning") {
    body = (
      <>
        <Thumb preview={source.preview} scanning />
        <div className="source-text" role="status">
          <strong>Reading {source.fileName}…</strong>
          <span>This takes a few seconds. You can keep typing meanwhile.</span>
        </div>
        <div className="source-actions">
          <button type="button" className="button small" onClick={props.onCancelScan}>
            Cancel
          </button>
        </div>
      </>
    );
  } else if (source.kind === "scanned") {
    body = (
      <>
        <Thumb preview={source.preview} />
        <div className="source-text" role="status">
          <strong>Filled in from {source.fileName}</strong>
          <span>
            Check the highlighted details, then {source.hasItems ? "tap who had what" : "add who was there"}.
          </span>
          {source.note && <span className="source-note">{source.note}</span>}
        </div>
        <div className="source-actions">
          <button type="button" className="button small" onClick={props.onUndo}>
            Undo
          </button>
          <button type="button" className="link-button" onClick={pick}>
            Scan another
          </button>
        </div>
      </>
    );
  } else if (source.kind === "failed") {
    body = (
      <>
        <span className="source-thumb is-failed" aria-hidden="true">
          <SourceIcon name="alert" />
        </span>
        <div className="source-text" role="alert">
          <strong>Couldn't use {source.fileName}</strong>
          <span>{source.message}</span>
        </div>
        <div className="source-actions">
          <button type="button" className="button small" onClick={pick}>
            Try another file
          </button>
          <button type="button" className="link-button" onClick={props.onDismiss}>
            Type it in instead
          </button>
        </div>
      </>
    );
  } else if (source.kind === "link") {
    body = (
      <>
        <span className="source-thumb is-icon" aria-hidden="true">
          <SourceIcon name={source.from === "applepay" ? "tap" : "file"} />
        </span>
        <div className="source-text" role="status">
          <strong>{source.from === "applepay" ? "From your Apple Pay payment" : "Filled in from a link"}</strong>
          <span>Check the highlighted details, then add who was there.</span>
        </div>
        <div className="source-actions">
          <button type="button" className="link-button" onClick={props.onDismiss}>
            Start over
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <span className="source-thumb is-icon" aria-hidden="true">
          <SourceIcon name="bank" />
        </span>
        <div className="source-text" role="status">
          <strong>
            Bill {source.position} of {source.total} from your import
          </strong>
          {source.description && <span className="source-quote">“{source.description}”</span>}
        </div>
        <div className="source-actions">
          {source.canRepeatPeople && (
            <button type="button" className="button small" onClick={props.onRepeatPeople}>
              Same people as last time
            </button>
          )}
          <button type="button" className="link-button" onClick={props.onSkip}>
            Skip this one
          </button>
          <button type="button" className="link-button muted" onClick={props.onStopImport}>
            Stop importing
          </button>
        </div>
      </>
    );
  }

  return (
    <div className={`source-card is-${source.kind}`}>
      {body}
      {fileInput}
    </div>
  );
}
