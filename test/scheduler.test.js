import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeState,
  describeEligibility,
  removePerson,
  peopleForSchedule,
} from "../js/store.js";
import {
  generateSpans,
  autoAssignSchedule,
  allEvents,
  frequencyLabel,
  applyPeopleToSpan,
  rotationBucket,
  nthWeekdayOfMonth,
  eventTitle,
} from "../js/schedule.js";
import { applyTitleTemplate, unknownTitleTokens, DEFAULT_TITLE_TEMPLATE } from "../js/title.js";
import { exportIcs, importIcs } from "../js/ics.js";
import { compressToBase64, decompressFromBase64, shareBundle } from "../js/share.js";
import { googleCalendarTemplateUrl } from "../js/google.js";

function person(id, name) {
  return { id, name, notes: "" };
}

function schedule(overrides = {}) {
  return {
    id: "sched-1",
    name: "Duty",
    eventTypeId: "type-1",
    frequency: "weekly",
    poolIds: [],
    personIds: [],
    useDefaultPool: false,
    slotsPerOccurrence: 1,
    startDate: "2026-01-03",
    endDate: "",
    avoidConsecutiveSameType: false,
    weekday: 6,
    daysOfMonth: [1, 15],
    monthMode: "day",
    monthDay: 1,
    monthOrdinal: 1,
    monthWeekday: 1,
    seasonMonths: [2, 5, 8, 11],
    yearMonth: 0,
    yearDay: 1,
    horizonMonths: 3,
    rotationUnit: "occurrence",
    rotationCount: 1,
    assignments: [],
    ...overrides,
  };
}

function stateWith(extra = {}) {
  const alice = person("a", "Alice");
  const bob = person("b", "Bob");
  const cara = person("c", "Cara");
  const base = {
    people: [alice, bob, cara],
    pools: [
      {
        id: "pool-default",
        name: "Weekend hosts",
        isDefault: true,
        personIds: ["a", "b", "c"],
      },
    ],
    eventTypes: [{ id: "type-1", name: "Host", color: "#2f6f5e", description: "Opens up" }],
    schedules: [],
    ...extra,
  };
  return normalizeState(base);
}

test("the horizon lists every occurrence, not a 40-item preview", () => {
  const spans = generateSpans(
    schedule({
      frequency: "weekly",
      weekday: 6,
      startDate: "2026-01-03",
      horizonMonths: 12,
      endDate: "",
    })
  );
  const end = new Date(2026, 0, 3);
  end.setMonth(end.getMonth() + 12);
  let expected = 0;
  for (let d = new Date(2026, 0, 3); d <= end; d.setDate(d.getDate() + 7)) expected += 1;
  assert.ok(expected > 40);
  assert.equal(spans.length, expected);
  assert.equal(spans[0].date, "2026-01-03");
  assert.equal(spans[spans.length - 1].date, "2027-01-02");
});

test("legacy monthly schedules stay on a day of the month", () => {
  const spans = generateSpans(
    schedule({
      frequency: "monthly",
      startDate: "2026-01-01",
      monthDay: 15,
      horizonMonths: 3,
      monthMode: undefined,
    })
  );
  assert.deepEqual(
    spans.map((s) => s.date),
    ["2026-01-15", "2026-02-15", "2026-03-15"]
  );
  assert.equal(spans[0].endDate, spans[0].date);
});

test("monthly weekday pattern supports the 2nd Tuesday and the last Friday", () => {
  assert.equal(nthWeekdayOfMonth(2026, 2, 2, 2).getDate(), 10);
  assert.equal(nthWeekdayOfMonth(2026, 1, 5, -1).getDate(), 27);

  const secondTuesday = generateSpans(
    schedule({
      frequency: "monthly",
      monthMode: "nth_weekday",
      monthOrdinal: 2,
      monthWeekday: 2,
      startDate: "2026-01-01",
      horizonMonths: 3,
    })
  );
  assert.deepEqual(
    secondTuesday.map((s) => s.date),
    ["2026-01-13", "2026-02-10", "2026-03-10"]
  );

  const lastFriday = generateSpans(
    schedule({
      frequency: "monthly",
      monthMode: "nth_weekday",
      monthOrdinal: -1,
      monthWeekday: 5,
      startDate: "2026-11-01",
      horizonMonths: 2,
    })
  );
  assert.equal(lastFriday[0].date, "2026-11-27");
  assert.equal(frequencyLabel({ frequency: "monthly", monthMode: "nth_weekday", monthOrdinal: -1, monthWeekday: 5 }), "Monthly · last Friday");
});

test("whole-month events cover the month instead of a single day", () => {
  const spans = generateSpans(
    schedule({
      frequency: "monthly",
      monthMode: "whole_month",
      startDate: "2026-03-10",
      horizonMonths: 2,
    })
  );
  assert.deepEqual(spans, [
    { date: "2026-03-10", endDate: "2026-03-31" },
    { date: "2026-04-01", endDate: "2026-04-30" },
    { date: "2026-05-01", endDate: "2026-05-10" },
  ]);
});

test("a checked pool is enough, including when those people are already on another schedule", () => {
  const first = schedule({
    id: "other",
    name: "Other",
    personIds: ["a"],
    assignments: [{ date: "2026-01-03", personIds: ["a"] }],
    avoidConsecutiveSameType: true,
  });
  const second = schedule({
    id: "this",
    name: "This",
    poolIds: ["pool-default"],
    personIds: [],
    avoidConsecutiveSameType: true,
    horizonMonths: 1,
  });
  let state = stateWith({ schedules: [first, second] });
  state = autoAssignSchedule(state, "this", { refill: true });
  const assigned = state.schedules.find((s) => s.id === "this").assignments;
  assert.ok(assigned.length > 1);
  assert.ok(assigned.every((a) => a.personIds.length === 1));
  const names = new Set(assigned.flatMap((a) => a.personIds));
  assert.ok(names.has("a"), "Alice is not skipped just because another schedule uses her");
});

test("the default pool alone schedules its members", () => {
  let state = stateWith({
    schedules: [
      schedule({
        useDefaultPool: true,
        personIds: [],
        poolIds: [],
        horizonMonths: 1,
      }),
    ],
  });
  const summary = describeEligibility(state, state.schedules[0]);
  assert.match(summary.note, /Checking it is enough/);
  assert.equal(summary.tone, "ok");
  assert.deepEqual(
    peopleForSchedule(state, state.schedules[0]).map((p) => p.id),
    ["a", "b", "c"]
  );
  state = autoAssignSchedule(state, "sched-1", { refill: true });
  const rows = state.schedules[0].assignments;
  assert.ok(rows.length >= 4);
  assert.ok(rows.every((row) => row.personIds.length === 1));
});

test("someone saved as an extra and in the pool is counted once", () => {
  const state = normalizeState({
    people: [
      { id: "a", name: "Alice" },
      { id: "b", name: "Bob" },
      { id: "z", name: "Zoe" },
    ],
    pools: [{ id: "p", name: "Hosts", isDefault: true, personIds: ["a", "b"] }],
    eventTypes: [{ id: "t", name: "Host", color: "#111" }],
    schedules: [
      {
        id: "s",
        name: "Duty",
        eventTypeId: "t",
        frequency: "weekly",
        weekday: 6,
        poolIds: ["p"],
        personIds: ["a", "z", "a"],
        useDefaultPool: true,
        startDate: "2026-01-03",
        horizonMonths: 1,
        slotsPerOccurrence: 1,
        rotationUnit: "occurrence",
      },
    ],
  });
  assert.deepEqual(state.schedules[0].personIds, ["z"]);
  const people = peopleForSchedule(state, state.schedules[0]);
  assert.deepEqual(
    people.map((p) => p.id),
    ["a", "b", "z"]
  );
  assert.equal(new Set(people.map((p) => p.id)).size, people.length);
  assert.equal(describeEligibility(state, state.schedules[0]).people.length, 3);
  const filled = autoAssignSchedule(state, "s", { refill: true });
  const order = filled.schedules[0].assignments.map((row) => row.personIds[0]);
  assert.deepEqual(order.slice(0, 4), ["a", "b", "z", "a"]);
  assert.ok(order.every((id) => ["a", "b", "z"].includes(id)));
});

test("an empty default pool is why extra people are still needed", () => {
  const state = stateWith({
    pools: [{ id: "pool-default", name: "Weekend hosts", isDefault: true, personIds: [] }],
    schedules: [schedule({ useDefaultPool: true, personIds: [], poolIds: ["pool-default"] })],
  });
  const summary = describeEligibility(state, state.schedules[0]);
  assert.equal(summary.people.length, 0);
  assert.match(summary.note, /has no one in it/);
  assert.match(summary.note, /not because the pool is used on another event/);
  const next = autoAssignSchedule(state, "sched-1", { refill: true });
  assert.deepEqual(next.schedules[0].assignments, []);
});

test("rotation keeps one person on every weekly date in a month, then moves on", () => {
  let state = stateWith({
    schedules: [
      schedule({
        useDefaultPool: true,
        rotationUnit: "month",
        rotationCount: 1,
        horizonMonths: 3,
      }),
    ],
  });
  state = autoAssignSchedule(state, "sched-1", { refill: true });
  const rows = state.schedules[0].assignments;
  const who = (date) => rows.find((row) => row.date === date).personIds[0];
  for (const date of ["2026-01-03", "2026-01-10", "2026-01-17", "2026-01-24", "2026-01-31"]) {
    assert.equal(who(date), "a", date);
    assert.equal(rotationBucket(date, state.schedules[0]), rotationBucket("2026-01-03", state.schedules[0]));
  }
  for (const date of ["2026-02-07", "2026-02-14", "2026-02-28"]) {
    assert.equal(who(date), "b", date);
  }
  assert.equal(who("2026-03-07"), "c");
  assert.notEqual(who("2026-01-03"), who("2026-02-07"));
});

test("a longer block rotates once per block and can cover several people", () => {
  let state = stateWith({
    people: [person("a", "Alice"), person("b", "Bob"), person("c", "Cara"), person("d", "Diego")],
    pools: [{ id: "pool-default", name: "Crew", isDefault: true, personIds: ["a", "b", "c", "d"] }],
    schedules: [
      schedule({
        useDefaultPool: true,
        slotsPerOccurrence: 2,
        rotationUnit: "month",
        rotationCount: 2,
        horizonMonths: 4,
      }),
    ],
  });
  state = autoAssignSchedule(state, "sched-1", { refill: true });
  const who = (date) =>
    state.schedules[0].assignments.find((row) => row.date === date).personIds.join(",");
  assert.equal(who("2026-01-03"), "a,b");
  assert.equal(who("2026-02-07"), "a,b");
  assert.equal(who("2026-03-07"), "c,d");
});

test("assigning a span covers every occurrence in that stretch", () => {
  const sched = schedule({ horizonMonths: 3, useDefaultPool: true });
  const applied = applyPeopleToSpan(sched, [], "2026-02-01", 1, "month", ["b", "c"]);
  assert.equal(applied.matched, 4);
  assert.ok(applied.assignments.every((row) => row.personIds.join() === "b,c"));
  assert.deepEqual(
    applied.assignments.map((row) => row.date),
    ["2026-02-07", "2026-02-14", "2026-02-21", "2026-02-28"]
  );
});

test("saved schedules without the new fields still load", () => {
  const state = normalizeState({
    people: [{ id: "a", name: "Alice" }],
    pools: [{ id: "p", name: "Crew", personIds: ["a"] }],
    eventTypes: [{ id: "t", name: "Host", color: "#111" }],
    schedules: [
      {
        id: "s",
        name: "Old",
        eventTypeId: "t",
        frequency: "monthly",
        poolIds: ["p"],
        personIds: [],
        startDate: "2026-01-01",
        monthDay: 4,
        assignments: [{ date: "2026-01-04", personIds: ["a"] }],
      },
    ],
  });
  const sched = state.schedules[0];
  assert.equal(sched.monthMode, "day");
  assert.equal(sched.rotationUnit, "occurrence");
  assert.equal(sched.useDefaultPool, false);
  assert.equal(sched.assignments[0].endDate, "");
  assert.equal(sched.assignments[0].personIds[0], "a");
  assert.equal(sched.titleTemplate, "Host · ${name}");
  assert.equal(sched.description, "");
  assert.equal(state.eventTypes, undefined);
  assert.equal(state.pools[0].isDefault, false);
});

test("renames carry through and removing a person keeps the assignment date", () => {
  let state = stateWith({
    schedules: [
      schedule({
        personIds: ["a", "b"],
        assignments: [{ date: "2026-01-03", personIds: ["a", "b"] }],
      }),
    ],
  });
  state = normalizeState({
    ...state,
    people: state.people.map((p) => (p.id === "a" ? { ...p, name: "Alicia" } : p)),
    schedules: state.schedules.map((s) => ({
      ...s,
      description: "Meet people at the door",
      titleTemplate: "${name} — ${people}",
    })),
    pools: state.pools.map((p) => (p.id === "pool-default" ? { ...p, name: "Hosts" } : p)),
  });
  const event = allEvents(state)[0];
  assert.equal(event.people.map((p) => p.name).join(", "), "Alicia, Bob");
  assert.equal(event.title, "Duty — Alicia, Bob");
  assert.equal(event.description, "Meet people at the door");
  assert.equal(state.pools.find((p) => p.id === "pool-default").name, "Hosts");
  assert.equal(state.schedules[0].assignments[0].personIds[0], "a");

  state = removePerson(state, "a");
  const row = state.schedules[0].assignments[0];
  assert.equal(row.date, "2026-01-03");
  assert.deepEqual(row.personIds, ["b"]);
  assert.equal(state.pools[0].personIds.includes("a"), false);
});

test("whole-month assignments export and import as multi-day events", () => {
  const state = stateWith({
    schedules: [
      schedule({
        frequency: "monthly",
        monthMode: "whole_month",
        startDate: "2026-04-01",
        assignments: [{ date: "2026-04-01", endDate: "2026-04-30", personIds: ["a"] }],
      }),
    ],
  });
  const ics = exportIcs(state);
  assert.match(ics, /DTSTART;VALUE=DATE:20260401/);
  assert.match(ics, /DTEND;VALUE=DATE:20260501/);
  assert.match(ics, /SUMMARY:Host · Duty/);
  assert.match(ics, /Details: Opens up/);

  const imported = importIcs(ics, normalizeState({ people: [], pools: [], schedules: [] }));
  const row = imported.state.schedules[0].assignments[0];
  assert.equal(row.date, "2026-04-01");
  assert.equal(row.endDate, "2026-04-30");
  assert.equal(imported.state.schedules[0].description, "Opens up");
  assert.equal(imported.state.eventTypes, undefined);
});

test("calendar titles use a safe token template", () => {
  assert.equal(DEFAULT_TITLE_TEMPLATE, "${name} · ${people}");
  assert.equal(applyTitleTemplate("${name} — ${person}", { name: "Duty", person: "Alice" }), "Duty — Alice");
  assert.equal(applyTitleTemplate("${name} ${nope}", { name: "Duty" }), "Duty ${nope}");
  assert.deepEqual(unknownTitleTokens("${name} ${nope} ${name}"), ["nope"]);
  assert.equal(applyTitleTemplate("${name + people}", { name: "Duty" }), "${name + people}");

  const migrated = normalizeState({
    people: [{ id: "a", name: "Alice" }],
    pools: [{ id: "p", name: "Hosts", personIds: ["a"] }],
    eventTypes: [{ id: "t", name: "Host", color: "#112233", description: "Opens up" }],
    schedules: [
      {
        id: "s",
        name: "Saturday host",
        eventTypeId: "t",
        poolIds: ["p"],
        startDate: "2026-01-03",
        weekday: 6,
        frequency: "weekly",
        horizonMonths: 1,
        assignments: [{ date: "2026-01-03", personIds: ["a"] }],
      },
    ],
  });
  const schedule = migrated.schedules[0];
  assert.equal(schedule.titleTemplate, "Host · ${name}");
  assert.equal(schedule.description, "Opens up");
  assert.equal(schedule.color, "#112233");
  assert.equal(migrated.eventTypes, undefined);
  const event = allEvents(migrated)[0];
  assert.equal(event.title, "Host · Saturday host");
  assert.equal(
    eventTitle(migrated, schedule, schedule.assignments[0], 1),
    "Host · Saturday host"
  );

  const custom = {
    ...schedule,
    titleTemplate: "${weekday} ${name}: ${people} (${count}) #${occurrence}",
  };
  assert.equal(
    eventTitle(migrated, custom, schedule.assignments[0], 1),
    "Saturday Saturday host: Alice (1) #1"
  );

  const upgraded = normalizeState({
    people: [{ id: "a", name: "Alice" }],
    schedules: [
      {
        id: "s",
        name: "Duty",
        titleTemplate: "${name}",
        startDate: "2026-01-03",
        assignments: [{ date: "2026-01-03", personIds: ["a"] }],
      },
    ],
  });
  assert.equal(upgraded.schedules[0].titleTemplate, "${name} · ${people}");
  assert.equal(allEvents(upgraded)[0].title, "Duty · Alice");

  const customKept = normalizeState({
    schedules: [
      {
        id: "s",
        name: "Duty",
        titleTemplate: "${name} — ${person}",
        startDate: "2026-01-03",
      },
    ],
  });
  assert.equal(customKept.schedules[0].titleTemplate, "${name} — ${person}");
});

test("share links round-trip one schedule and its people", async () => {
  const state = normalizeState({
    people: [
      { id: "a", name: "Alice" },
      { id: "z", name: "Zoe" },
    ],
    pools: [{ id: "p", name: "Hosts", isDefault: true, personIds: ["a"] }],
    schedules: [
      {
        id: "s",
        name: "Duty",
        poolIds: ["p"],
        useDefaultPool: true,
        startDate: "2026-01-03",
        assignments: [{ date: "2026-01-03", personIds: ["a"] }],
      },
    ],
  });
  const bundle = shareBundle(state, state.schedules[0]);
  assert.deepEqual(bundle.people.map((person) => person.id), ["a"]);
  assert.equal(bundle.pools[0].id, "p");
  const packed = await compressToBase64(bundle);
  assert.equal(packed.includes("+"), false);
  assert.equal(packed.includes("/"), false);
  const back = await decompressFromBase64(packed);
  assert.equal(back.schedule.name, "Duty");
  assert.equal(back.people[0].name, "Alice");
});

test("Google Calendar template links cover the whole occurrence", () => {
  const url = new URL(
    googleCalendarTemplateUrl({
      title: "Duty · Alice",
      date: "2026-04-01",
      endDate: "2026-04-30",
      details: "Opens up",
    })
  );
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  assert.equal(url.searchParams.get("dates"), "20260401/20260501");
  assert.equal(url.searchParams.get("text"), "Duty · Alice");
  const oneDay = new URL(
    googleCalendarTemplateUrl({ title: "Duty", date: "2026-12-05", endDate: "2026-12-05" })
  );
  assert.equal(oneDay.searchParams.get("dates"), "20261205/20261206");
});
