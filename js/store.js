import { uid } from "./id.js";
import { DEFAULT_TITLE_TEMPLATE, PREVIOUS_DEFAULT_TITLE_TEMPLATE } from "./title.js";

export const STORAGE_KEY = "simple_scheduler:v1";
export const APP_VERSION = 3;
export const DEFAULT_SCHEDULE_COLOR = "#2f6f5e";

export const MONTH_MODES = [
  { value: "day", label: "A day of the month" },
  { value: "nth_weekday", label: "A weekday (2nd Tuesday, last Friday…)" },
  { value: "whole_month", label: "The whole month" },
];

export const MONTH_ORDINALS = [
  { value: 1, label: "1st" },
  { value: 2, label: "2nd" },
  { value: 3, label: "3rd" },
  { value: 4, label: "4th" },
  { value: -1, label: "last" },
];

export const ROTATION_UNITS = [
  { value: "occurrence", label: "Every occurrence" },
  { value: "day", label: "Days" },
  { value: "week", label: "Weeks" },
  { value: "month", label: "Months" },
  { value: "quarter", label: "Quarters" },
  { value: "season", label: "Seasons" },
  { value: "year", label: "Years" },
];

export const SPAN_UNITS = [
  { value: "day", label: "days" },
  { value: "week", label: "weeks" },
  { value: "month", label: "months" },
  { value: "quarter", label: "quarters" },
  { value: "season", label: "seasons" },
  { value: "year", label: "years" },
];

export const FREQUENCIES = [
  { value: "weekly", label: "Weekly" },
  { value: "twice_monthly", label: "2 times a month" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "seasonally", label: "Seasonally" },
  { value: "yearly", label: "Yearly" },
];

export const WEEKDAYS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

export const SEASONS = [
  { value: "spring", label: "Spring", month: 2, day: 20 },
  { value: "summer", label: "Summer", month: 5, day: 21 },
  { value: "autumn", label: "Autumn", month: 8, day: 22 },
  { value: "winter", label: "Winter", month: 11, day: 21 },
];

export function byName(a, b) {
  return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, {
    sensitivity: "base",
    numeric: true,
  });
}

export function emptyState() {
  return {
    version: APP_VERSION,
    people: [],
    pools: [],
    schedules: [],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch {
    return emptyState();
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function normalizeState(input) {
  const base = emptyState();
  if (!input || typeof input !== "object") return base;

  const people = Array.isArray(input.people)
    ? input.people
        .filter((p) => p && typeof p.name === "string" && p.name.trim())
        .map((p) => ({
          id: String(p.id || uid("person")),
          name: String(p.name).trim(),
          notes: p.notes ? String(p.notes) : "",
        }))
    : [];

  const peopleIds = new Set(people.map((p) => p.id));

  const pools = Array.isArray(input.pools)
    ? input.pools
        .filter((p) => p && typeof p.name === "string" && p.name.trim())
        .map((p) => ({
          id: String(p.id || uid("pool")),
          name: String(p.name).trim(),
          isDefault: Boolean(p.isDefault),
          personIds: Array.isArray(p.personIds)
            ? p.personIds.map(String).filter((id) => peopleIds.has(id))
            : [],
        }))
    : [];

  // One default pool. Keep the first flagged pool in the saved order.
  let seenDefault = false;
  for (const pool of pools) {
    if (!pool.isDefault) continue;
    if (seenDefault) pool.isDefault = false;
    else seenDefault = true;
  }

  const eventTypes = Array.isArray(input.eventTypes)
    ? input.eventTypes
        .filter((e) => e && typeof e.name === "string" && e.name.trim())
        .map((e) => ({
          id: String(e.id || ""),
          name: String(e.name).trim(),
          description: typeof e.description === "string" ? e.description.trim() : "",
          color: normalizeColor(e.color, ""),
        }))
    : [];

  const poolIds = new Set(pools.map((p) => p.id));

  const schedules = Array.isArray(input.schedules)
    ? input.schedules
        .filter((s) => s && typeof s.name === "string" && s.name.trim())
        .map((s) => normalizeSchedule(s, peopleIds, poolIds, eventTypes, pools))
    : [];

  return {
    version: APP_VERSION,
    people: people.slice().sort(byName),
    pools: pools.slice().sort(byName),
    schedules: schedules.slice().sort(byName),
  };
}

function normalizeColor(value, fallback) {
  return typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)
    ? value
    : fallback;
}

function migratedTitle(scheduleName, typeName, explicit) {
  const saved = typeof explicit === "string" ? explicit.trim() : "";
  if (saved && saved !== PREVIOUS_DEFAULT_TITLE_TEMPLATE) return saved;
  const type = String(typeName || "").trim();
  const name = String(scheduleName || "").trim();
  if (!saved && type && type !== name) return `${type.replace(/\$\{/g, "")} · \${name}`;
  return DEFAULT_TITLE_TEMPLATE;
}

function normalizeSchedule(s, peopleIds, poolIds, eventTypes, pools) {
  const freqValues = new Set(FREQUENCIES.map((f) => f.value));
  const frequency = freqValues.has(s.frequency) ? s.frequency : "weekly";
  const legacyType = eventTypes.find((type) => type.id && type.id === String(s.eventTypeId || ""));

  const monthModes = new Set(MONTH_MODES.map((m) => m.value));
  const rotationUnits = new Set(ROTATION_UNITS.map((u) => u.value));
  const ordinal = Number(s.monthOrdinal);
  const monthOrdinal = MONTH_ORDINALS.some((o) => o.value === ordinal) ? ordinal : 1;

  return {
    id: String(s.id || uid("sched")),
    name: String(s.name).trim(),
    description:
      typeof s.description === "string" && s.description.trim()
        ? s.description.trim()
        : legacyType?.description || "",
    color: normalizeColor(s.color, "") || legacyType?.color || DEFAULT_SCHEDULE_COLOR,
    titleTemplate: migratedTitle(s.name, legacyType?.name, s.titleTemplate),
    frequency,
    poolIds: Array.isArray(s.poolIds)
      ? s.poolIds.map(String).filter((id) => poolIds.has(id))
      : [],
    personIds: dedupedPersonIds(
      {
        poolIds: Array.isArray(s.poolIds) ? s.poolIds.map(String) : [],
        personIds: Array.isArray(s.personIds) ? s.personIds.map(String) : [],
        useDefaultPool: Boolean(s.useDefaultPool),
      },
      pools,
      peopleIds
    ),
    useDefaultPool: Boolean(s.useDefaultPool),
    slotsPerOccurrence: Math.max(1, Math.min(50, Number(s.slotsPerOccurrence) || 1)),
    startDate: isIsoDate(s.startDate) ? s.startDate : todayIso(),
    endDate: isIsoDate(s.endDate) ? s.endDate : "",
    avoidConsecutiveSameType: Boolean(s.avoidConsecutiveSameType),
    weekday: Number.isInteger(s.weekday) ? clamp(s.weekday, 0, 6) : 1,
    daysOfMonth: normalizeDaysOfMonth(s.daysOfMonth),
    monthMode: monthModes.has(s.monthMode) ? s.monthMode : "day",
    monthDay: clamp(Number(s.monthDay) || 1, 1, 31),
    monthOrdinal,
    monthWeekday: Number.isInteger(s.monthWeekday) ? clamp(s.monthWeekday, 0, 6) : 1,
    seasonMonths: Array.isArray(s.seasonMonths) && s.seasonMonths.length
      ? s.seasonMonths.map(Number).filter((m) => m >= 0 && m <= 11)
      : [2, 5, 8, 11],
    yearMonth: clamp(Number(s.yearMonth) || 0, 0, 11),
    yearDay: clamp(Number(s.yearDay) || 1, 1, 31),
    horizonMonths: clamp(Number(s.horizonMonths) || 12, 1, 60),
    rotationUnit: rotationUnits.has(s.rotationUnit) ? s.rotationUnit : "occurrence",
    rotationCount: clamp(Number(s.rotationCount) || 1, 1, 3650),
    assignments: Array.isArray(s.assignments)
      ? s.assignments
          .filter((a) => a && isIsoDate(a.date))
          .map((a) => ({
            date: a.date,
            endDate: isIsoDate(a.endDate) && a.endDate > a.date ? a.endDate : "",
            personIds: Array.isArray(a.personIds)
              ? a.personIds.map(String).filter((id) => peopleIds.has(id))
              : [],
          }))
      : [],
  };
}

function normalizeDaysOfMonth(days) {
  if (!Array.isArray(days) || days.length === 0) return [1, 15];
  const cleaned = [...new Set(days.map(Number).filter((d) => d >= 1 && d <= 31))].sort(
    (a, b) => a - b
  );
  return cleaned.length ? cleaned.slice(0, 2) : [1, 15];
}

export function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function todayIso() {
  const d = new Date();
  return toIsoDate(d);
}

export function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseIsoDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function defaultPool(state) {
  return (state.pools || []).find((p) => p.isDefault) || null;
}

/** Pools that actually contribute people to this schedule. */
export function poolsForSchedule(state, schedule) {
  const ids = new Set(schedule.poolIds || []);
  if (schedule.useDefaultPool) {
    const pool = defaultPool(state);
    if (pool) ids.add(pool.id);
  }
  return (state.pools || []).filter((p) => ids.has(p.id));
}

/** Person ids covered by the pools selected on this schedule, including the default pool. */
export function poolMemberIds(state, schedule) {
  const ids = new Set();
  const pools = Array.isArray(state) ? state : (state && state.pools) || [];
  const byId = new Map(pools.map((pool) => [pool.id, pool]));
  for (const poolId of schedule.poolIds || []) {
    const pool = byId.get(poolId);
    if (!pool) continue;
    for (const pid of pool.personIds || []) ids.add(pid);
  }
  if (schedule.useDefaultPool) {
    const def = pools.find((pool) => pool.isDefault);
    if (def) {
      for (const pid of def.personIds || []) ids.add(pid);
    }
  }
  return ids;
}

/**
 * Extras are only people who are not already in a selected pool.
 * Someone saved in both places is kept once, on the pool.
 */
export function dedupedPersonIds(schedule, pools, knownIds = null) {
  const covered = poolMemberIds(pools, schedule);
  const seen = new Set();
  const extras = [];
  for (const id of schedule.personIds || []) {
    const pid = String(id);
    if (knownIds && !knownIds.has(pid)) continue;
    if (covered.has(pid) || seen.has(pid)) continue;
    seen.add(pid);
    extras.push(pid);
  }
  return extras;
}

export function peopleForSchedule(state, schedule) {
  const ids = new Set(dedupedPersonIds(schedule, state.pools));
  for (const pid of poolMemberIds(state, schedule)) ids.add(pid);
  return state.people.filter((p) => ids.has(p.id)).sort(byName);
}

function joinNames(people) {
  const names = people.map((p) => p.name);
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

/**
 * Why this schedule can or cannot be filled from its pools.
 * A checked pool is enough. People are not left out because another
 * schedule already uses them or this pool. An empty pool is the case
 * that still needs members or extra people.
 */
export function describeEligibility(state, schedule) {
  const pools = poolsForSchedule(state, schedule);
  const people = peopleForSchedule(state, schedule);
  const viaPool = new Map();
  for (const pool of pools) {
    for (const pid of pool.personIds) {
      const prev = viaPool.get(pid);
      viaPool.set(pid, prev ? `${prev}, ${pool.name}` : pool.name);
    }
  }

  const def = defaultPool(state);
  const emptyPools = pools.filter((p) => !p.personIds.length);
  let tone = "ok";
  let note = "";

  if (schedule.useDefaultPool && !def) {
    tone = "warn";
    note =
      "No pool is marked as the default. On the Pools tab, use Make default on a pool. You can also check a pool below. Extra people are optional.";
  } else if (schedule.useDefaultPool && def && !def.personIds.length && people.length === 0) {
    tone = "warn";
    note = `Default pool “${def.name}” has no one in it, so checking it cannot schedule anyone until you add members on the Pools tab. You can pick extra people instead. This is not because the pool is used on another event.`;
  } else if (pools.length && emptyPools.length === pools.length && people.length === 0) {
    tone = "warn";
    note =
      "The pool you checked has no members, so nobody is scheduled from it. Add people to the pool, or pick extra people. Another event using this pool does not block it.";
  } else if (!people.length) {
    tone = "warn";
    note = "Check the default pool or a pool below. Extra people are optional.";
  } else if (schedule.useDefaultPool && def && def.personIds.length) {
    const fromDef = state.people.filter((p) => def.personIds.includes(p.id)).sort(byName);
    note = `Default pool “${def.name}” already includes ${joinNames(fromDef)}. Checking it is enough to schedule them. Extra people are only for someone who is not in that pool.`;
  } else if (pools.length) {
    note = `Includes ${joinNames(people)} from the checked pools. You do not need to pick them again as extra people.`;
  } else {
    note = `Scheduling ${joinNames(people)} from extra people. A pool is optional.`;
  }

  return { people, pools, viaPool, note, tone };
}

/**
 * Drop a person everywhere. Assignment dates stay, with whoever is left,
 * so a duty does not disappear just because one person was removed.
 */
export function removePerson(state, personId) {
  const id = String(personId);
  return normalizeState({
    ...state,
    people: state.people.filter((p) => p.id !== id),
    pools: state.pools.map((p) => ({
      ...p,
      personIds: p.personIds.filter((pid) => pid !== id),
    })),
    schedules: state.schedules.map((s) => ({
      ...s,
      personIds: (s.personIds || []).filter((pid) => pid !== id),
      assignments: (s.assignments || []).map((a) => ({
        ...a,
        personIds: (a.personIds || []).filter((pid) => pid !== id),
      })),
    })),
  });
}

export function mergeStates(current, incoming, mode = "replace") {
  if (mode === "replace") return normalizeState(incoming);
  const next = structuredClone(current);
  const incomingNorm = normalizeState(incoming);

  const byId = (list) => new Map(list.map((item) => [item.id, item]));

  const people = byId(next.people);
  for (const p of incomingNorm.people) people.set(p.id, p);
  next.people = [...people.values()];

  const pools = byId(next.pools);
  for (const p of incomingNorm.pools) pools.set(p.id, p);
  next.pools = [...pools.values()];

  const schedules = byId(next.schedules);
  for (const s of incomingNorm.schedules) schedules.set(s.id, s);
  next.schedules = [...schedules.values()];

  return normalizeState(next);
}
