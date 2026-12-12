// The title / date / category fields shared by the new-bill and edit-bill forms.

import { useId, useState, type CSSProperties } from "react";
import { CATEGORIES, MAX_TAG_LENGTH, MAX_TAGS, MAX_TITLE_LENGTH, type CategoryId } from "../config";
import { addTag, tagKey } from "../lib/tags";

export interface Details {
  title: string;
  date: string;
  category: CategoryId;
}

/** `filled`: the value came from a receipt, a link or an import, so it's highlighted to check. */
type Filled = { filled?: boolean };
const fieldClass = (filled?: boolean) => `field${filled ? " is-filled" : ""}`;

export function TitleField({ value, onChange, filled }: { value: string; onChange: (v: string) => void } & Filled) {
  return (
    <label className={fieldClass(filled)}>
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

export function DateField({
  value,
  max,
  onChange,
  filled,
}: { value: string; max: string; onChange: (v: string) => void } & Filled) {
  return (
    <label className={fieldClass(filled)}>
      <span className="field-label">Date</span>
      <input type="date" name="date" value={value} max={max} required onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function CategoryField({
  value,
  onChange,
  filled,
}: { value: CategoryId; onChange: (v: CategoryId) => void } & Filled) {
  return (
    <fieldset className={fieldClass(filled)}>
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

/**
 * Tags as removable chips plus a text box. Enter or a comma adds what's typed; picking a
 * suggestion adds it straight away; Backspace in the empty box removes the last tag.
 */
export function TagsField({
  value,
  onChange,
  suggestions,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Tags already used on other bills, most recent first. */
  suggestions: string[];
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const full = value.length >= MAX_TAGS;
  const taken = new Set(value.map(tagKey));
  const offered = suggestions.filter((s) => !taken.has(tagKey(s)));

  function commit(raw: string) {
    const result = addTag(value, raw);
    setProblem(result.problem ?? "");
    if (result.problem) return;
    if (result.tags !== value) onChange(result.tags);
    setText("");
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor={`${id}-input`}>
        Tags <span className="optional">optional</span>
      </label>
      <div className="tag-input">
        {value.map((tag) => (
          <span className="tag" key={tag}>
            {tag}
            <button
              type="button"
              aria-label={`Remove tag ${tag}`}
              onClick={() => {
                onChange(value.filter((t) => t !== tag));
                setProblem("");
              }}
            >
              ×
            </button>
          </span>
        ))}
        {!full && (
          <input
            id={`${id}-input`}
            list={`${id}-list`}
            maxLength={MAX_TAG_LENGTH + 2}
            autoComplete="off"
            placeholder={value.length ? "Add another" : "Like Hawaii trip"}
            value={text}
            onChange={(e) => {
              const next = e.target.value;
              // Choosing from the suggestions (rather than typing) adds the tag right away.
              const typed = (e.nativeEvent as InputEvent).inputType;
              const chosen = (!typed || typed === "insertReplacementText") && offered.includes(next);
              if (chosen) commit(next);
              else if (next.endsWith(",")) commit(next.slice(0, -1));
              else {
                setText(next);
                setProblem("");
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // add the tag, don't submit the form
                commit(text);
              } else if (e.key === "Backspace" && !text && value.length) {
                onChange(value.slice(0, -1));
              }
            }}
            onBlur={() => text && commit(text)}
          />
        )}
      </div>
      <datalist id={`${id}-list`}>
        {offered.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <p className={`hint${problem ? " is-off" : ""}`} role={problem ? "alert" : undefined}>
        {problem ||
          (full
            ? `That's the most a bill can have (${MAX_TAGS}).`
            : "Group bills together, like a trip. Press Enter to add each one.")}
      </p>
    </div>
  );
}
