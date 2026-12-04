// Rename the app here.
export const APP_NAME = "Aftertab";

// Colors live in styles.css as --cat-<id> so they can change with the theme.
// Keep this list in step with firestore.rules.
export const CATEGORIES = [
  { id: "food", label: "Food & drink" },
  { id: "housing", label: "Housing" },
  { id: "transportation", label: "Transportation" },
  { id: "entertainment", label: "Entertainment" },
  { id: "supplies", label: "Supplies" },
  { id: "personal", label: "Personal" },
  { id: "other", label: "Other" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];
export type Category = (typeof CATEGORIES)[number];

export function categoryById(id: string): Category {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]!;
}

export const MAX_TOTAL_CENTS = 10_000_000; // $100,000
export const MAX_PARTICIPANTS = 20;
export const MAX_TITLE_LENGTH = 80;
export const MAX_NAME_LENGTH = 40;

// Keep these in step with firestore.rules.
export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 30;
export const MAX_FRIENDS = 500;
