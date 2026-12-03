// The title / date / category fields shared by the new-bill and edit-bill forms.

import type { CSSProperties } from "react";
import { CATEGORIES, MAX_TITLE_LENGTH, type CategoryId } from "../config";

export interface Details {
  title: string;
  date: string;
  category: CategoryId;
}

export function TitleField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span className="field-label">What was it for?</span>
      <input
        name="title"
        maxLength={MAX_TITLE_LENGTH}
        placeholder="Friday dinner at Lula's"
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function DateField({ value, max, onChange }: { value: string; max: string; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span className="field-label">Date</span>
      <input type="date" name="date" value={value} max={max} required onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function CategoryField({ value, onChange }: { value: CategoryId; onChange: (v: CategoryId) => void }) {
  return (
    <fieldset className="field">
      <legend className="field-label">Category</legend>
      <div className="chips">
        {CATEGORIES.map((c) => (
          <label key={c.id} className="chip" style={{ "--cat": `var(--cat-${c.id})` } as CSSProperties}>
            <input
              type="radio"
              name="category"
              value={c.id}
              checked={value === c.id}
              onChange={() => onChange(c.id)}
            />
            <span>{c.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** What's wrong with the details, or null. */
export function detailsProblem(d: Details, today: string): string | null {
  if (!d.title.trim()) return "Give the bill a name so everyone recognizes it.";
  if (!d.date || d.date > today) return "Pick a date that isn't in the future.";
  return null;
}
