import { parseIsoDate, peopleForSchedule, poolsForSchedule, toIsoDate } from "./store.js";
import { applyTitleTemplate, titleTokenValues } from "./title.js";

/**
 * Generate occurrence dates for a schedule within its horizon.
 * Point events are a single day. Whole-month events include an inclusive endDate.
 */
export function generateSpans(schedule, fromDate = null) {
  const start = parseIsoDate(schedule.startDate);
  const horizonEnd = addMonths(start, schedule.horizonMonths || 12);
  const end = schedule.endDate
    ? minDate(parseIsoDate(schedule.endDate), horizonEnd)
    : horizonEnd;
  const from = fromDate ? parseIsoDate(fromDate) : start;
  const cursorStart = maxDate(start, from);

  const spans = [];
  switch (schedule.frequency) {
    case "weekly":
      collectWeekly(spans, cursorStart, end, schedule.weekday ?? 1);
      break;
    case "twice_monthly":
      collectTwiceMonthly(spans, cursorStart, end, schedule.daysOfMonth || [1, 15]);
      break;
    case "monthly":
      collectMonthlyMode(spans, cursorStart, end, schedule);
      break;
    case "quarterly":
      collectQuarterly(spans, cursorStart, end, schedule.monthDay || 1);
      break;
    case "seasonally":
      collectSeasonally(
        spans,
        cursorStart,
        end,
        schedule.seasonMonths || [2, 5, 8, 11],
        schedule.monthDay || 20
      );
      break;
    case "yearly":
      collectYearly(spans, cursorStart, end, schedule.yearMonth ?? 0, schedule.yearDay || 1);
      break;
    default:
      collectWeekly(spans, cursorStart, end, 1);
  }
  return spans.map((span) => ({
    date: toIsoDate(span.start),
    endDate: toIsoDate(span.end),
  }));
}

export function generateOccurrences(schedule, fromDate = null) {
  return generateSpans(schedule, fromDate).map((span) => span.date);
}

function pushPoint(out, date) {
  out.push({ start: date, end: date });
}

function collectWeekly(out, start, end, weekday) {
  let d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  while (d <= end) {
    pushPoint(out, new Date(d));
    d.setDate(d.getDate() + 7);
  }
}

function collectTwiceMonthly(out, start, end, daysOfMonth) {
  const days = [...new Set(daysOfMonth)].sort((a, b) => a - b);
  let y = start.getFullYear();
  let m = start.getMonth();
  while (true) {
    for (const day of days) {
      const d = clampDay(y, m, day);
      if (d >= start && d <= end) pushPoint(out, d);
    }
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    if (new Date(y, m, 1) > end) break;
  }
}

function collectMonthlyMode(out, start, end, schedule) {
  const mode = schedule.monthMode || "day";
  if (mode === "whole_month") {
    collectWholeMonths(out, start, end);
    return;
  }
  if (mode === "nth_weekday") {
    collectNthWeekday(
      out,
      start,
      end,
      schedule.monthOrdinal || 1,
      schedule.monthWeekday ?? schedule.weekday ?? 1
    );
    return;
  }
  collectMonthly(out, start, end, schedule.monthDay || 1);
}

function collectMonthly(out, start, end, monthDay) {
  let y = start.getFullYear();
  let m = start.getMonth();
  while (true) {
    const d = clampDay(y, m, monthDay);
    if (d >= start && d <= end) pushPoint(out, d);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    if (new Date(y, m, 1) > end) break;
  }
}

/** 1–4 = nth weekday of the month. -1 = the last weekday of the month. */
export function nthWeekdayOfMonth(year, month, weekday, ordinal) {
  if (ordinal === -1) {
    const last = new Date(year, month + 1, 0);
    const d = new Date(last);
    while (d.getDay() !== weekday) d.setDate(d.getDate() - 1);
    return d;
  }
  const d = new Date(year, month, 1);
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  d.setDate(d.getDate() + (Math.max(1, ordinal) - 1) * 7);
  return d;
}

function collectNthWeekday(out, start, end, ordinal, weekday) {
  let y = start.getFullYear();
  let m = start.getMonth();
  while (true) {
    const d = nthWeekdayOfMonth(y, m, weekday, ordinal);
    if (d >= start && d <= end) pushPoint(out, d);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    if (new Date(y, m, 1) > end) break;
  }
}

function collectWholeMonths(out, start, end) {
  let y = start.getFullYear();
  let m = start.getMonth();
  while (true) {
    const monthStart = new Date(y, m, 1);
    const monthEnd = new Date(y, m + 1, 0);
    if (monthStart > end) break;
    if (monthEnd >= start) {
      out.push({
        start: maxDate(monthStart, start),
        end: minDate(monthEnd, end),
      });
    }
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
}

function collectQuarterly(out, start, end, monthDay) {
  let y = start.getFullYear();
  let qMonth = Math.floor(start.getMonth() / 3) * 3;
  while (true) {
    const d = clampDay(y, qMonth, monthDay);
    if (d >= start && d <= end) pushPoint(out, d);
    qMonth += 3;
    if (qMonth > 11) {
      qMonth = 0;
      y += 1;
    }
    if (new Date(y, qMonth, 1) > end) break;
  }
}

function collectSeasonally(out, start, end, seasonMonths, monthDay) {
  const months = [...new Set(seasonMonths)].sort((a, b) => a - b);
  let y = start.getFullYear();
  while (true) {
    let any = false;
    for (const month of months) {
      const d = clampDay(y, month, monthDay);
      if (d > end) return;
      if (d >= start) {
        pushPoint(out, d);
        any = true;
      } else {
        any = true;
      }
    }
    y += 1;
    if (!any && new Date(y, 0, 1) > end) break;
    if (new Date(y, 0, 1) > end) break;
  }
}

function collectYearly(out, start, end, yearMonth, yearDay) {
  let y = start.getFullYear();
  while (true) {
    const d = clampDay(y, yearMonth, yearDay);
    if (d > end) break;
    if (d >= start) pushPoint(out, d);
    y += 1;
  }
}

function clampDay(year, month, day) {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, last));
}

function addMonths(date, months) {
  const day = date.getDate();
  const d = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

function minDate(a, b) {
  return a < b ? a : b;
}

function maxDate(a, b) {
  return a > b ? a : b;
}

function daysBetween(a, b) {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

const SEASON_STARTS = [
  { month: 2, day: 20 },
  { month: 5, day: 21 },
  { month: 8, day: 22 },
  { month: 11, day: 21 },
];

/** Spring of year Y is index Y*4. Winter that starts the previous December is Y*4 - 1. */
export function seasonIndex(date) {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();
  let passed = 0;
  for (let i = 0; i < SEASON_STARTS.length; i++) {
    const s = SEASON_STARTS[i];
    if (m > s.month || (m === s.month && d >= s.day)) passed = i + 1;
  }
  if (passed === 0) return (y - 1) * 4 + 3;
  return y * 4 + (passed - 1);
}

function seasonStartFromIndex(index) {
  const year = Math.floor(index / 4);
  const which = ((index % 4) + 4) % 4;
  const spec = SEASON_STARTS[which];
  const y = which === 3 ? year : year;
  // index y*4+3 is winter starting Dec 21 of year y.
  return new Date(y, spec.month, spec.day);
}

/**
 * Bucket id for rotation. Occurrence mode is one bucket per date.
 * Day/week windows start on the schedule start date.
 * Month, quarter, season, and year windows follow the calendar.
 */
export function rotationBucket(isoDate, schedule) {
  const unit = schedule.rotationUnit || "occurrence";
  const count = Math.max(1, Number(schedule.rotationCount) || 1);
  if (unit === "occurrence") return `occurrence:${isoDate}`;
  const date = parseIsoDate(isoDate);
  const start = parseIsoDate(schedule.startDate);
  if (unit === "day" || unit === "week") {
    const spanDays = unit === "week" ? 7 * count : count;
    const index = Math.floor(daysBetween(start, date) / spanDays);
    return `${unit}:${index}`;
  }
  if (unit === "month") {
    const months =
      (date.getFullYear() - start.getFullYear()) * 12 + (date.getMonth() - start.getMonth());
    return `month:${Math.floor(months / count)}`;
  }
  if (unit === "quarter") {
    const q = (y, m) => y * 4 + Math.floor(m / 3);
    const index = q(date.getFullYear(), date.getMonth()) - q(start.getFullYear(), start.getMonth());
    return `quarter:${Math.floor(index / count)}`;
  }
  if (unit === "year") {
    const index = date.getFullYear() - start.getFullYear();
    return `year:${Math.floor(index / count)}`;
  }
  if (unit === "season") {
    const index = seasonIndex(date) - seasonIndex(start);
    return `season:${Math.floor(index / count)}`;
  }
  return `occurrence:${isoDate}`;
}

export function groupSpans(schedule, spans) {
  const groups = [];
  for (const span of spans) {
    const key = rotationBucket(span.date, schedule);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, spans: [] };
      groups.push(group);
    }
    group.spans.push(span);
  }
  return groups;
}

/** Inclusive last day of a coverage span that starts on startIso and lasts count units. */
export function spanEndInclusive(startIso, count, unit) {
  const n = Math.max(1, Number(count) || 1);
  const start = parseIsoDate(startIso);
  if (unit === "week") {
    const end = new Date(start);
    end.setDate(end.getDate() + n * 7 - 1);
    return toIsoDate(end);
  }
  if (unit === "month" || unit === "quarter" || unit === "year") {
    const months = unit === "quarter" ? n * 3 : unit === "year" ? n * 12 : n;
    const end = addMonths(start, months);
    end.setDate(end.getDate() - 1);
    return toIsoDate(end);
  }
  if (unit === "season") {
    const next = seasonStartFromIndex(seasonIndex(start) + n);
    next.setDate(next.getDate() - 1);
    return toIsoDate(next);
  }
  const end = new Date(start);
  end.setDate(end.getDate() + n - 1);
  return toIsoDate(end);
}

export function applyPeopleToSpan(schedule, assignments, startIso, count, unit, personIds) {
  const end = spanEndInclusive(startIso, count, unit);
  const spans = generateSpans(schedule);
  const next = (assignments || []).map((a) => ({
    date: a.date,
    endDate: a.endDate || "",
    personIds: [...(a.personIds || [])],
  }));
  let matched = 0;
  for (const span of spans) {
    if (span.date < startIso || span.date > end) continue;
    matched += 1;
    const row = {
      date: span.date,
      endDate: span.endDate && span.endDate !== span.date ? span.endDate : "",
      personIds: [...personIds],
    };
    const idx = next.findIndex((a) => a.date === span.date);
    if (idx >= 0) next[idx] = row;
    else next.push(row);
  }
  next.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { assignments: next, matched, end };
}

export function rotationPhrase(schedule) {
  const unit = schedule.rotationUnit || "occurrence";
  const n = Math.max(1, Number(schedule.rotationCount) || 1);
  if (unit === "occurrence") return "Rotates every occurrence";
  const words = {
    day: "day",
    week: "week",
    month: "month",
    quarter: "quarter",
    season: "season",
    year: "year",
  };
  const word = words[unit] || unit;
  const plural = n === 1 ? word : `${word}s`;
  return `Same people for ${n} ${plural}, then the next people in the pool`;
}

/**
 * Previous assignments on this schedule only, used to avoid the same person twice in a row.
 */
function scheduleHistory(state, scheduleId) {
  const schedule = state.schedules.find((item) => item.id === scheduleId);
  const list = [];
  for (const assignment of schedule?.assignments || []) {
    list.push({
      date: assignment.date,
      personIds: [...(assignment.personIds || [])],
    });
  }
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return list;
}

/**
 * Auto-assign people to schedule occurrences.
 * Pool members are enough — extra people are optional.
 * Rotation advances once per block (one occurrence, or a span of days/weeks/…).
 * When avoidConsecutiveSameType is on, a person who covered the immediately
 * previous block of this schedule is skipped if alternatives exist.
 */
export function autoAssignSchedule(state, scheduleId, { refill = false } = {}) {
  const schedule = state.schedules.find((s) => s.id === scheduleId);
  if (!schedule) return state;

  const pool = peopleForSchedule(state, schedule);
  if (!pool.length) {
    return {
      ...state,
      schedules: state.schedules.map((s) =>
        s.id === scheduleId ? { ...s, assignments: refill ? [] : s.assignments } : s
      ),
    };
  }

  const spans = generateSpans(schedule);
  const groups = groupSpans(schedule, spans);
  const existingByDate = new Map(
    (schedule.assignments || []).map((a) => [a.date, [...(a.personIds || [])]])
  );

  const history = scheduleHistory(
    {
      ...state,
      schedules: state.schedules.map((s) =>
        s.id === scheduleId
          ? {
              ...s,
              assignments: refill
                ? []
                : s.assignments.filter((a) => !spans.some((span) => span.date === a.date)),
            }
          : s
      ),
    },
    scheduleId
  );

  const slots = schedule.slotsPerOccurrence || 1;
  const avoid = Boolean(schedule.avoidConsecutiveSameType);
  const blockMode = (schedule.rotationUnit || "occurrence") !== "occurrence";
  const rotation = [...pool];
  let rotIndex = 0;
  const newAssignments = [];

  const remember = (span, personIds) => {
    newAssignments.push({
      date: span.date,
      endDate: span.endDate && span.endDate !== span.date ? span.endDate : "",
      personIds,
    });
    pushHistory(history, span.date, personIds);
  };

  for (const group of groups) {
    const existing = group.spans.map((span) => existingByDate.get(span.date) || []);
    const filled = existing.filter((ids) => ids.length);
    if (!refill && filled.length === group.spans.length) {
      group.spans.forEach((span, i) => remember(span, existing[i]));
      continue;
    }
    if (!refill && blockMode && filled.length) {
      const reuse = filled[0];
      for (const span of group.spans) remember(span, [...reuse]);
      continue;
    }

    const firstDate = group.spans[0].date;
    const blocked = avoid ? peopleOnPrevious(history, firstDate) : new Set();
    const picked = pickPeople(rotation, rotIndex, slots, blocked);
    rotIndex = picked.rotIndex;
    for (const span of group.spans) remember(span, [...picked.chosen]);
  }

  return {
    ...state,
    schedules: state.schedules.map((s) =>
      s.id === scheduleId ? { ...s, assignments: newAssignments } : s
    ),
  };
}

function pickPeople(rotation, rotIndex, slots, blocked) {
  const chosen = [];
  const prefer = rotation.filter((p) => !blocked.has(p.id));
  const fallback = rotation.filter((p) => !chosen.includes(p.id));
  let index = rotIndex;

  const pickFrom = (list) => {
    while (chosen.length < slots && list.length) {
      let picked = null;
      for (let i = 0; i < rotation.length; i++) {
        const idx = (index + i) % rotation.length;
        const candidate = rotation[idx];
        if (list.some((p) => p.id === candidate.id) && !chosen.includes(candidate.id)) {
          picked = candidate;
          index = (idx + 1) % rotation.length;
          break;
        }
      }
      if (!picked) break;
      chosen.push(picked.id);
      const at = list.findIndex((p) => p.id === picked.id);
      if (at >= 0) list.splice(at, 1);
    }
  };

  pickFrom(prefer);
  if (chosen.length < slots) pickFrom(fallback);
  return { chosen, rotIndex: index };
}

function pushHistory(history, date, personIds) {
  history.push({ date, personIds: [...personIds] });
  history.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function peopleOnPrevious(history, date) {
  let prev = null;
  for (const entry of history) {
    if (entry.date < date) prev = entry;
    else break;
  }
  return new Set(prev ? prev.personIds : []);
}

export function eventTitle(state, schedule, assignment, index = 1) {
  const peopleById = new Map((state.people || []).map((person) => [person.id, person]));
  const people = (assignment?.personIds || [])
    .map((id) => peopleById.get(id))
    .filter(Boolean)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base", numeric: true }));
  const pool = poolsForSchedule(state, schedule)
    .map((item) => item.name)
    .join(", ");
  const values = titleTokenValues({
    name: schedule.name,
    people,
    pool,
    description: schedule.description || "",
    date: assignment?.date || schedule.startDate || "",
    endDate: assignment?.endDate || assignment?.date || schedule.startDate || "",
    index,
  });
  return applyTitleTemplate(schedule.titleTemplate, values);
}

/**
 * Flatten all assignments across schedules for calendar display.
 */
export function allEvents(state) {
  const peopleById = new Map(state.people.map((p) => [p.id, p]));
  const events = [];

  for (const schedule of state.schedules) {
    const spans = generateSpans(schedule);
    const indexByDate = new Map(spans.map((span, index) => [span.date, index + 1]));
    const assignments = [...(schedule.assignments || [])].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0
    );
    assignments.forEach((a, fallbackIndex) => {
      const index = indexByDate.get(a.date) || fallbackIndex + 1;
      const people = (a.personIds || [])
        .map((id) => peopleById.get(id))
        .filter(Boolean)
        .sort((left, right) =>
          String(left.name || "").localeCompare(String(right.name || ""), undefined, {
            sensitivity: "base",
            numeric: true,
          })
        );
      events.push({
        date: a.date,
        endDate: a.endDate && a.endDate > a.date ? a.endDate : "",
        scheduleId: schedule.id,
        scheduleName: schedule.name,
        description: schedule.description || "",
        color: schedule.color || "#2f6f5e",
        title: eventTitle(state, schedule, a, index),
        people,
        frequency: schedule.frequency,
        when: frequencyLabel(schedule),
        rotation: rotationPhrase(schedule),
        index,
      });
    });
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.scheduleName.localeCompare(b.scheduleName);
  });
  return events;
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDINALS = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", "-1": "last" };

export function frequencyLabel(value) {
  if (value && typeof value === "object") return describeFrequency(value);
  const map = {
    weekly: "Weekly",
    twice_monthly: "2× / month",
    monthly: "Monthly",
    quarterly: "Quarterly",
    seasonally: "Seasonally",
    yearly: "Yearly",
  };
  return map[value] || value;
}

function describeFrequency(schedule) {
  const base = frequencyLabel(schedule.frequency);
  if (schedule.frequency !== "monthly") return base;
  if (schedule.monthMode === "nth_weekday") {
    const which = ORDINALS[String(schedule.monthOrdinal)] || "1st";
    const day = WEEKDAY_NAMES[schedule.monthWeekday] || "Monday";
    return `Monthly · ${which} ${day}`;
  }
  if (schedule.monthMode === "whole_month") return "Monthly · whole month";
  return `Monthly · day ${schedule.monthDay || 1}`;
}
