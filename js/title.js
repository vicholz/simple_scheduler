/** Calendar title templates. Tokens use ${name} syntax. Never eval. */

export const DEFAULT_TITLE_TEMPLATE = "${name} · ${people}";
/** Previous default, upgraded when a saved template was never customized. */
export const PREVIOUS_DEFAULT_TITLE_TEMPLATE = "${name}";

export const TITLE_TOKENS = [
  { token: "name", label: "Schedule name" },
  { token: "people", label: "Everyone assigned, comma-separated" },
  { token: "person", label: "First assigned person" },
  { token: "first", label: "Same as person" },
  { token: "count", label: "How many people are assigned" },
  { token: "date", label: "Start date (YYYY-MM-DD)" },
  { token: "endDate", label: "End date, or the start date for a single day" },
  { token: "weekday", label: "Weekday of the start date" },
  { token: "month", label: "Month of the start date" },
  { token: "year", label: "Year of the start date" },
  { token: "pool", label: "Pools used by this schedule" },
  { token: "description", label: "Schedule description" },
  { token: "index", label: "1-based occurrence number" },
  { token: "occurrence", label: "Same as index" },
];

const KNOWN_TOKENS = new Set(TITLE_TOKENS.map((item) => item.token));
const TOKEN_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function unknownTitleTokens(template) {
  const source = String(template || "");
  const unknown = [];
  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const key = match[1];
    if (!KNOWN_TOKENS.has(key) && !unknown.includes(key)) unknown.push(key);
  }
  return unknown;
}

/** Replace known ${token} placeholders. Unknown tokens stay in the text. */
export function applyTitleTemplate(template, values) {
  const source =
    typeof template === "string" && template.trim() ? template : DEFAULT_TITLE_TEMPLATE;
  return source.replace(TOKEN_PATTERN, (match, key) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return match;
    const value = values[key];
    return value == null ? "" : String(value);
  });
}

export function titleTokenValues({
  name = "",
  people = [],
  pool = "",
  description = "",
  date = "",
  endDate = "",
  index = 1,
}) {
  const names = people.map((person) => (typeof person === "string" ? person : person?.name || "")).filter(Boolean);
  const start = parseDay(date);
  const end = endDate && endDate !== date ? endDate : date;
  return {
    name: String(name || ""),
    people: names.join(", "),
    person: names[0] || "",
    first: names[0] || "",
    count: String(names.length),
    date: date || "",
    endDate: end || "",
    weekday: start ? WEEKDAY_NAMES[start.getDay()] : "",
    month: start ? MONTH_NAMES[start.getMonth()] : "",
    year: start ? String(start.getFullYear()) : "",
    pool: String(pool || ""),
    description: String(description || ""),
    index: String(index || 1),
    occurrence: String(index || 1),
  };
}

function parseDay(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return null;
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}
