// Turning a bank's description of a payment into a bill name and a category guess.

import { MAX_TITLE_LENGTH, type CategoryId } from "../../config";

// Card-network and processor prefixes that say nothing about where the money went.
const PREFIXES = [
  /^purchase authorized on \d{1,2}\/\d{1,2}\s+/i,
  /^(?:recurring |pos |debit card |check ?card |visa |mc |contactless |online |apple pay |web )*(?:purchase|payment|debit|pos)\b[\s:-]*/i,
  /^(?:pos|debit|card|visa|ach|ppd|web|contactless)\b[\s:-]+/i,
  /^(?:sq|tst|sp|pp|paypal|py|ckc|dd|ic)\s?\*\s*/i,
];

// Names that stay in capitals when a shouted statement line is put into title case.
const ACRONYMS = new Set(
  "AMC BBQ BP CVS DSW HBO IHOP IKEA KFC LA MTA NBA NFL NYC SF TJ UPS USA USPS BART".split(" ")
);

function titleCase(text: string): string {
  return text
    .split(" ")
    .map((word) =>
      ACRONYMS.has(word) || /^[A-Z]{1,3}&[A-Z]{1,3}$/.test(word) // PG&E, AT&T, H&M
        ? word
        : word.toLowerCase().replace(/(^|[-/&(])([a-z])/g, (_, gap: string, ch: string) => gap + ch.toUpperCase())
    )
    .join(" ");
}

/**
 * A readable name from a statement line:
 * "SQ *BLUE BOTTLE COFFEE     SAN FRANCISCO CA" -> "Blue Bottle Coffee".
 */
export function cleanMerchant(raw: string): string {
  // Statements often pad the merchant from the city with a run of spaces: keep the merchant.
  let s = raw.replace(/\p{Cc}/gu, " ").trim().split(/\s{3,}|\t/)[0]!;
  for (let pass = 0; pass < 3; pass++) for (const p of PREFIXES) s = s.replace(p, "");
  s = s
    .replace(/\b(?:x{2,}|\*{2,})\d{2,}\b/gi, " ") // masked card numbers
    .replace(/\b(?:card|ref|id|store)\s*#?\s*\d+\b/gi, " ")
    .replace(/#\s*\d+/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ") // dates
    .replace(/\s*\*\s*[a-z]*\d[a-z\d]*\b.*$/i, "") // "AIRBNB * HMXYZ123": a booking code after a star
    .replace(/\b[\w.-]*\d{4,}[\w.-]*\b/g, " ") // long numbers and codes
    .replace(/\s+/g, " ")
    .replace(/^[\s*#:.,-]+|[\s*#:,-]+$/g, "")
    .trim();
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters && letters === letters.toUpperCase()) {
    s = titleCase(s.replace(/\b([A-Z]{2,}) S\b/g, "$1'S")); // "TRADER JOE S": the bank dropped an apostrophe
  }
  if (!s) s = raw.replace(/\s+/g, " ").trim();
  return s.slice(0, MAX_TITLE_LENGTH).trim();
}

// Checked in order: the first match wins, so "Uber Eats" is food before "Uber" is transport.
const RULES: [CategoryId, RegExp][] = [
  [
    "food",
    /uber\s*eats|doordash|grubhub|postmates|seamless|instacart|caviar|restaurant|\bcaf[eé]\b|coffee|espresso|starbucks|dunkin|blue bottle|peet|philz|pizza|burger|taco|sushi|ramen|\bgrill|kitchen|bistro|bakery|\bbar\b|\bpub\b|brew|tavern|diner|\bdeli\b|chipotle|mcdonald|wendy|subway|panera|sweetgreen|shake shack|in-n-out|chick-fil|whole ?foods|wholefds|trader joe|safeway|kroger|publix|aldi|wegmans|h-e-b|grocer|supermarket|food|dining|\beats?\b|\bwine\b|liquor|boba|\btea\b|donut|bagel|noodle|\bthai\b|\bpho\b|ice cream|creamery|steakhouse|cantina|trattoria|osteria|izakaya|brunch/i,
  ],
  [
    "transportation",
    /\buber\b|\blyft\b|taxi|\bcab\b|transit|\bmetro\b|\bmta\b|\bbart\b|clipper|caltrain|amtrak|airline|airways|\bdelta\b|united air|american air|southwest|jetblue|alaska air|frontier air|spirit air|parking|\bpark ?mobile|\btoll|fastrak|e-?zpass|\bshell\b|chevron|exxon|mobil|\barco\b|\bbp\b|\bgas\b|fuel|hertz|\bavis\b|enterprise rent|zipcar|turo|\blime\b|citi ?bike|transport|travel|train|\bbus\b|ferry/i,
  ],
  [
    "housing",
    /\brent\b|landlord|property|apartment|utilit|electric|pg&e|\bpge\b|con ?ed|comcast|xfinity|spectrum|fios|internet|\bwater\b|sewer|trash|airbnb|vrbo|hotel|marriott|hilton|hyatt|\binn\b|lodging|housing|mortgage|bills & utilities|home insurance/i,
  ],
  [
    "entertainment",
    /netflix|spotify|hulu|disney|\bhbo\b|youtube|apple tv|cinema|movie|theat(?:er|re)|\bamc\b|regal|ticketmaster|stubhub|eventbrite|seatgeek|concert|museum|bowling|karaoke|\bsteam\b|playstation|xbox|nintendo|\bgames?\b|\bgolf|entertainment|arcade|\bzoo\b|aquarium|festival/i,
  ],
  [
    "supplies",
    /\btarget\b|walmart|costco|home depot|lowe'?s|\bikea\b|amazon|amzn|bed bath|staples|office depot|best buy|hardware|supplies|shopping|merchandise|dollar tree|daiso|container store|\bmuji\b|uniqlo/i,
  ],
  [
    "personal",
    /\bcvs\b|walgreens|rite aid|pharmacy|salon|barber|\bspa\b|\bgym\b|fitness|equinox|yoga|pilates|health|medical|doctor|dental|clinic|sephora|ulta|personal/i,
  ],
];

/** A best guess at the category from a merchant's name or a bank's own category label. */
export function guessCategory(...texts: (string | undefined)[]): CategoryId {
  for (const text of texts) {
    if (!text) continue;
    for (const [category, pattern] of RULES) if (pattern.test(text)) return category;
  }
  return "other";
}
