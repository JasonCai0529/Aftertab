// A dropdown for choosing a person: an ARIA combobox. Arrows move, Enter picks,
// Escape closes. Used to pick friends for a bill and to find people to befriend.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Person } from "../lib/types";
import { Avatar } from "./bits";

interface Props {
  /** Accessible name and placeholder for the text box. */
  label: string;
  placeholder: string;
  /**
   * The options for what's typed. Called with "" when the box opens empty, if
   * `openWhenEmpty` is set. May be async (e.g. a server search).
   */
  search: (query: string) => Person[] | Promise<Person[]>;
  /** Changes whenever `search` would give different answers, so results refresh. */
  searchKey: string;
  /** Show the full list as soon as the box is focused, before anything is typed. */
  openWhenEmpty?: boolean;
  /** Wait this long after typing stops before searching. */
  debounceMs?: number;
  noMatch: (query: string) => ReactNode;
  onPick: (person: Person) => void;
  /** Extra text shown on the right of each option. */
  aside?: (person: Person) => ReactNode;
  onError?: (err: unknown) => void;
  id?: string;
}

export function PersonPicker({
  label,
  placeholder,
  search,
  searchKey,
  openWhenEmpty = false,
  debounceMs = 0,
  noMatch,
  onPick,
  aside,
  onError,
  id,
}: Props) {
  const listId = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Person[] | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef(search);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    searchRef.current = search;
    onErrorRef.current = onError;
  });

  const query = text.trim();
  const showing = open && (query !== "" || openWhenEmpty);

  useEffect(() => {
    if (!showing) {
      setResults(null);
      return;
    }
    let stale = false;
    const run = async () => {
      try {
        const found = await searchRef.current(query);
        if (stale) return; // a newer search has started
        setResults(found);
        setActive((i) => Math.min(i, Math.max(found.length - 1, 0)));
      } catch (err) {
        if (!stale) onErrorRef.current?.(err);
      }
    };
    const timer = setTimeout(run, query ? debounceMs : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [showing, query, searchKey, debounceMs]);

  // Keep the highlighted option in view while arrowing through a long list.
  useEffect(() => {
    if (results?.length) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, results, listId]);

  function pick(p: Person) {
    onPick(p);
    setText("");
    setActive(0);
    inputRef.current?.focus();
  }

  const expanded = showing && results !== null;

  return (
    <div className="person-search">
      <input
        ref={inputRef}
        id={id}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && results.length ? `${listId}-${active}` : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault(); // don't submit the form
            const choice = expanded ? results[active] : undefined;
            if (choice) pick(choice);
          } else if (e.key === "Escape") {
            if (expanded) e.preventDefault();
            setOpen(false);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) setOpen(true);
            else if (results?.length) setActive((i) => (i + 1) % results.length);
          } else if (e.key === "ArrowUp" && results?.length) {
            e.preventDefault();
            setActive((i) => (i - 1 + results.length) % results.length);
          }
        }}
      />
      {expanded && (
        <ul id={listId} className="suggestions" role="listbox" aria-label={label}>
          {results.length ? (
            results.map((p, i) => (
              <li
                key={p.uid}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault(); // keep focus in the text box
                  pick(p);
                }}
              >
                <Avatar name={p.displayName} />
                <span className="option-text">
                  <strong>{p.displayName}</strong> <span>@{p.username}</span>
                </span>
                {aside && <span className="option-aside">{aside(p)}</span>}
              </li>
            ))
          ) : (
            <li className="no-match" role="presentation" onMouseDown={(e) => e.preventDefault()}>
              {noMatch(query)}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
