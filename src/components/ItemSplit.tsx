// Splitting by item: each line from the receipt, with everyone's initials to tap on what
// they had. A line nobody is tapped on is shared by everyone.

import { formatCents } from "../lib/money";
import type { ItemClaims, ItemSplit, ReceiptItem } from "../lib/import/itemSplit";
import type { Person } from "../lib/types";
import { hueOf, initialsOf } from "./bits";

export function ItemSplitEditor({
  items,
  claims,
  people,
  split,
  onToggle,
}: {
  items: ReceiptItem[];
  claims: ItemClaims;
  people: Person[];
  split: ItemSplit;
  onToggle: (itemId: string, uid: string) => void;
}) {
  const extra = split.extraCents;
  return (
    <div className="item-split">
      <ul className="item-list">
        {items.map((item) => {
          const who = (claims[item.id] ?? []).filter((u) => people.some((p) => p.uid === u));
          return (
            <li className={`item${who.length ? "" : " is-shared"}`} key={item.id}>
              <span className="item-name">
                {item.name}
                {!who.length && <span className="item-shared-note">Shared by everyone</span>}
              </span>
              <span className="item-amount">{formatCents(item.amountCents)}</span>
              <span className="item-who" role="group" aria-label={`Who had ${item.name}`}>
                {people.map((p) => (
                  <button
                    type="button"
                    key={p.uid}
                    className="who"
                    aria-pressed={who.includes(p.uid)}
                    aria-label={`${p.displayName} had ${item.name}`}
                    title={p.displayName}
                    style={hueOf(p.displayName)}
                    onClick={() => onToggle(item.id, p.uid)}
                  >
                    {initialsOf(p.displayName)}
                  </button>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint item-summary">
        Items come to {formatCents(split.itemsCents)}.{" "}
        {extra > 0
          ? `The other ${formatCents(extra)} (tax, tip, fees) is shared in proportion.`
          : extra < 0
            ? `The ${formatCents(-extra)} discount comes off in proportion.`
            : "Nothing else to share."}
      </p>
    </div>
  );
}
