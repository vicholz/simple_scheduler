import { uid } from "./id.js";
import {
  FREQUENCIES,
  SEASONS,
  MONTH_MODES,
  MONTH_ORDINALS,
  ROTATION_UNITS,
  SPAN_UNITS,
  loadState,
  saveState,
  emptyState,
  normalizeState,
  mergeStates,
  peopleForSchedule,
  describeEligibility,
  poolMemberIds,
  removePerson,
  defaultPool,
  todayIso,
} from "./store.js";
import {
  generateSpans,
  groupSpans,
  autoAssignSchedule,
  allEvents,
  frequencyLabel,
  rotationPhrase,
  applyPeopleToSpan,
} from "./schedule.js";
import { exportIcs, importIcs } from "./ics.js";

const APP_REPO = "vicholz/simple_scheduler";

const state = {
  data: loadState(),
  view: "people",
  activeScheduleId: null,
  status: "",
  editingPersonId: null,
  editingPoolId: null,
  editingTypeId: null,
};

const els = {};
const STATUS_MS = 10000;
let statusTimer = null;
let shownStatus = "";

function $(sel, root = document) {
  return root.querySelector(sel);
}

function $all(sel, root = document) {
  return [...root.querySelectorAll(sel)];
}

function commit(next, status = "") {
  state.data = normalizeState(next);
  state.status = status;
  saveState(state.data);
  render();
}

function setView(view) {
  state.view = view;
  render();
  if (view === "people") focusPersonInput();
}

function focusPersonInput() {
  if (state.view !== "people") return;
  const input = $("#person-name");
  if (!input) return;
  input.focus();
}

function dismissStatus() {
  clearTimeout(statusTimer);
  statusTimer = null;
  state.status = "";
  shownStatus = "";
  renderStatus();
}

function init() {
  cacheEls();
  bindGlobal();
  if (!state.data.schedules.length) state.activeScheduleId = null;
  else if (!state.activeScheduleId) state.activeScheduleId = state.data.schedules[0].id;
  initSpanUnits();
  maybeLoadDemo();
  render();
  if (state.view === "people") focusPersonInput();
  loadAppVersion();
}

function initSpanUnits() {
  const select = $("#span-unit");
  if (!select || select.options.length) return;
  for (const unit of SPAN_UNITS) {
    const opt = document.createElement("option");
    opt.value = unit.value;
    opt.textContent = unit.label;
    select.appendChild(opt);
  }
  select.value = "month";
}

function cacheEls() {
  els.main = $("#main");
  els.status = $("#global-status");
  els.views = {
    people: $("#view-people"),
    pools: $("#view-pools"),
    schedules: $("#view-schedules"),
    calendar: $("#view-calendar"),
    data: $("#view-data"),
  };
}

function bindGlobal() {
  $all(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  window.addEventListener("hashchange", () => maybeLoadDemo());

  // People
  $("#person-form").addEventListener("submit", onAddPerson);
  $("#person-name").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    $("#person-form").requestSubmit();
  });
  $("#global-status-close").addEventListener("click", dismissStatus);

  // Pools
  $("#pool-form").addEventListener("submit", onAddPool);

  // Event types
  $("#etype-form").addEventListener("submit", onAddEventType);

  // Schedules
  $("#btn-new-schedule").addEventListener("click", onNewSchedule);
  $("#btn-delete-schedule").addEventListener("click", onDeleteSchedule);
  $("#schedule-select").addEventListener("change", (e) => {
    state.activeScheduleId = e.target.value;
    render();
  });
  $("#schedule-form").addEventListener("submit", onSaveSchedule);
  $("#btn-generate").addEventListener("click", () => onGenerate(false));
  $("#btn-regenerate").addEventListener("click", () => onGenerate(true));
  $("#btn-clear-assignments").addEventListener("click", onClearAssignments);
  $("#btn-assign-span").addEventListener("click", onAssignSpan);

  // Data
  $("#btn-export-json").addEventListener("click", onExportJson);
  $("#btn-export-ics").addEventListener("click", onExportIcs);
  $("#btn-copy-json").addEventListener("click", onCopyJson);
  $("#import-json-file").addEventListener("change", onImportJsonFile);
  $("#import-ics-file").addEventListener("change", onImportIcsFile);
  $("#btn-import-json-paste").addEventListener("click", onImportJsonPaste);
  $("#btn-reset").addEventListener("click", onReset);
}

function maybeLoadDemo() {
  if (location.hash === "#demo") loadDemo(false);
  updateDemoButton();
}

function updateDemoButton() {
  const btn = $("#btn-demo");
  if (!btn) return;
  if (location.hash === "#demo") {
    btn.textContent = "Exit demo";
    btn.title = "Clear demo data and leave demo mode";
    btn.onclick = (e) => {
      e.preventDefault();
      location.hash = "";
      commit(emptyState(), "Demo cleared.");
    };
  } else {
    btn.textContent = "Demo";
    btn.title = "Load sample people, pools, and schedules";
    btn.onclick = (e) => {
      e.preventDefault();
      location.hash = "#demo";
    };
  }
}

function loadDemo(force) {
  if (!force && location.hash !== "#demo") return;
  const alice = { id: uid("person"), name: "Alice Nguyen", notes: "" };
  const bob = { id: uid("person"), name: "Bob Okonkwo", notes: "" };
  const cara = { id: uid("person"), name: "Cara Singh", notes: "" };
  const diego = { id: uid("person"), name: "Diego Alvarez", notes: "" };
  const emma = { id: uid("person"), name: "Emma Berg", notes: "" };
  const farah = { id: uid("person"), name: "Farah Haddad", notes: "" };

  const hosts = {
    id: uid("pool"),
    name: "Weekend hosts",
    isDefault: true,
    personIds: [alice.id, bob.id, cara.id],
  };
  const oncall = {
    id: uid("pool"),
    name: "On-call rotation",
    personIds: [diego.id, emma.id, farah.id, alice.id],
  };

  const types = [
    { id: uid("etype"), name: "Host", color: "#2f6f5e", description: "Opens the room and locks up" },
    { id: uid("etype"), name: "On-call", color: "#b45a2a", description: "Answers urgent calls" },
    { id: uid("etype"), name: "All-hands", color: "#3d5a80", description: "" },
  ];

  const start = todayIso();
  let data = {
    version: 1,
    people: [alice, bob, cara, diego, emma, farah],
    pools: [hosts, oncall],
    eventTypes: types,
    schedules: [
      {
        id: uid("sched"),
        name: "Saturday host",
        eventTypeId: types[0].id,
        frequency: "weekly",
        poolIds: [hosts.id],
        personIds: [],
        slotsPerOccurrence: 1,
        startDate: start,
        endDate: "",
        avoidConsecutiveSameType: true,
        weekday: 6,
        daysOfMonth: [1, 15],
        monthMode: "day",
        monthDay: 1,
        monthOrdinal: 2,
        monthWeekday: 2,
        seasonMonths: [2, 5, 8, 11],
        yearMonth: 0,
        yearDay: 1,
        horizonMonths: 6,
        rotationUnit: "month",
        rotationCount: 1,
        useDefaultPool: true,
        assignments: [],
      },
      {
        id: uid("sched"),
        name: "Primary on-call",
        eventTypeId: types[1].id,
        frequency: "twice_monthly",
        poolIds: [oncall.id],
        personIds: [],
        slotsPerOccurrence: 1,
        startDate: start,
        endDate: "",
        avoidConsecutiveSameType: true,
        weekday: 1,
        daysOfMonth: [1, 15],
        monthMode: "day",
        monthDay: 1,
        monthOrdinal: 1,
        monthWeekday: 1,
        seasonMonths: [2, 5, 8, 11],
        yearMonth: 0,
        yearDay: 1,
        horizonMonths: 6,
        rotationUnit: "occurrence",
        rotationCount: 1,
        useDefaultPool: false,
        assignments: [],
      },
      {
        id: uid("sched"),
        name: "Seasonal kickoff",
        eventTypeId: types[2].id,
        frequency: "seasonally",
        poolIds: [],
        personIds: [alice.id, diego.id, emma.id],
        slotsPerOccurrence: 2,
        startDate: start,
        endDate: "",
        avoidConsecutiveSameType: false,
        weekday: 1,
        daysOfMonth: [1, 15],
        monthMode: "day",
        monthDay: 20,
        monthOrdinal: 1,
        monthWeekday: 1,
        seasonMonths: [2, 5, 8, 11],
        yearMonth: 0,
        yearDay: 1,
        horizonMonths: 18,
        rotationUnit: "occurrence",
        rotationCount: 1,
        useDefaultPool: false,
        assignments: [],
      },
      {
        id: uid("sched"),
        name: "Second Tuesday briefing",
        eventTypeId: types[2].id,
        frequency: "monthly",
        poolIds: [],
        personIds: [],
        slotsPerOccurrence: 1,
        startDate: start,
        endDate: "",
        avoidConsecutiveSameType: false,
        weekday: 2,
        daysOfMonth: [1, 15],
        monthMode: "nth_weekday",
        monthDay: 1,
        monthOrdinal: 2,
        monthWeekday: 2,
        seasonMonths: [2, 5, 8, 11],
        yearMonth: 0,
        yearDay: 1,
        horizonMonths: 6,
        rotationUnit: "occurrence",
        rotationCount: 1,
        useDefaultPool: true,
        assignments: [],
      },
      {
        id: uid("sched"),
        name: "Month-long coverage",
        eventTypeId: types[0].id,
        frequency: "monthly",
        poolIds: [],
        personIds: [],
        slotsPerOccurrence: 2,
        startDate: start,
        endDate: "",
        avoidConsecutiveSameType: false,
        weekday: 1,
        daysOfMonth: [1, 15],
        monthMode: "whole_month",
        monthDay: 1,
        monthOrdinal: 1,
        monthWeekday: 1,
        seasonMonths: [2, 5, 8, 11],
        yearMonth: 0,
        yearDay: 1,
        horizonMonths: 4,
        rotationUnit: "occurrence",
        rotationCount: 1,
        useDefaultPool: true,
        assignments: [],
      },
    ],
  };

  for (const schedule of data.schedules) {
    data = autoAssignSchedule(data, schedule.id, { refill: true });
  }

  state.activeScheduleId = data.schedules[0].id;
  commit(data, "Demo data loaded.");
  state.view = "calendar";
  render();
}

/* ---------- People ---------- */

function onAddPerson(e) {
  e.preventDefault();
  const input = $("#person-name");
  const name = input.value.trim();
  if (!name) return;
  const people = [...state.data.people, { id: uid("person"), name, notes: "" }];
  input.value = "";
  commit({ ...state.data, people }, `Added ${name}.`);
  focusPersonInput();
}

function onRenamePerson(id, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return;
  state.editingPersonId = null;
  commit(
    {
      ...state.data,
      people: state.data.people.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
    },
    "Name updated everywhere this person is scheduled."
  );
}

function onDeletePerson(id) {
  const person = state.data.people.find((p) => p.id === id);
  if (!person) return;
  if (
    !confirm(
      `Remove ${person.name}? They will be taken off pools and existing assignments. Those dates stay, with whoever is left.`
    )
  ) {
    return;
  }
  state.editingPersonId = null;
  commit(removePerson(state.data, id), `Removed ${person.name}.`);
}

/* ---------- Pools ---------- */

function onAddPool(e) {
  e.preventDefault();
  const input = $("#pool-name");
  const name = input.value.trim();
  if (!name) return;
  const pools = [...state.data.pools, { id: uid("pool"), name, personIds: [] }];
  input.value = "";
  commit({ ...state.data, pools }, `Pool “${name}” created.`);
}

function onRenamePool(id, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return;
  state.editingPoolId = null;
  commit(
    {
      ...state.data,
      pools: state.data.pools.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
    },
    "Pool renamed. Schedules that use it keep the same people."
  );
}

function onMakeDefaultPool(id) {
  const pool = state.data.pools.find((p) => p.id === id);
  if (!pool) return;
  commit(
    {
      ...state.data,
      pools: state.data.pools.map((p) => ({ ...p, isDefault: p.id === id })),
    },
    `${pool.name} is the default pool.`
  );
}

function onDeletePool(id) {
  const pool = state.data.pools.find((p) => p.id === id);
  if (!pool) return;
  if (!confirm(`Delete pool “${pool.name}”?`)) return;
  const pools = state.data.pools.filter((p) => p.id !== id);
  const schedules = state.data.schedules.map((s) => ({
    ...s,
    poolIds: s.poolIds.filter((pid) => pid !== id),
  }));
  commit({ ...state.data, pools, schedules }, "Pool deleted.");
}

function onTogglePoolMember(poolId, personId, checked) {
  const pools = state.data.pools.map((p) => {
    if (p.id !== poolId) return p;
    const set = new Set(p.personIds);
    if (checked) set.add(personId);
    else set.delete(personId);
    return { ...p, personIds: [...set] };
  });
  commit({ ...state.data, pools });
}

/* ---------- Event types ---------- */

function onAddEventType(e) {
  e.preventDefault();
  const name = $("#etype-name").value.trim();
  const color = $("#etype-color").value || "#2f6f5e";
  const description = $("#etype-desc").value.trim();
  if (!name) return;
  const eventTypes = [
    ...state.data.eventTypes,
    { id: uid("etype"), name, color, description },
  ];
  $("#etype-name").value = "";
  $("#etype-desc").value = "";
  commit({ ...state.data, eventTypes }, `Event type “${name}” added.`);
}

function onSaveEventType(id, fields) {
  const name = String(fields.name || "").trim();
  if (!name) return;
  state.editingTypeId = null;
  commit(
    {
      ...state.data,
      eventTypes: state.data.eventTypes.map((t) =>
        t.id === id
          ? {
              ...t,
              name,
              description: String(fields.description || "").trim(),
              color: fields.color || t.color,
            }
          : t
      ),
    },
    "Event type updated. Existing events of this type show the new name."
  );
}

function onDeleteEventType(id) {
  if (state.data.eventTypes.length <= 1) {
    alert("Keep at least one event type.");
    return;
  }
  const type = state.data.eventTypes.find((t) => t.id === id);
  if (!type) return;
  if (!confirm(`Delete event type “${type.name}”?`)) return;
  const eventTypes = state.data.eventTypes.filter((t) => t.id !== id);
  const fallback = eventTypes[0].id;
  const schedules = state.data.schedules.map((s) =>
    s.eventTypeId === id ? { ...s, eventTypeId: fallback } : s
  );
  commit({ ...state.data, eventTypes, schedules }, "Event type deleted.");
}

/* ---------- Schedules ---------- */

function onNewSchedule() {
  const name = prompt("Schedule name", "New schedule");
  if (!name || !name.trim()) return;
  const schedule = {
    id: uid("sched"),
    name: name.trim(),
    eventTypeId: state.data.eventTypes[0]?.id || "",
    frequency: "weekly",
    poolIds: [],
    personIds: [],
    slotsPerOccurrence: 1,
    startDate: todayIso(),
    endDate: "",
    avoidConsecutiveSameType: true,
    weekday: 1,
    daysOfMonth: [1, 15],
    monthMode: "day",
    monthDay: 1,
    monthOrdinal: 1,
    monthWeekday: 1,
    seasonMonths: [2, 5, 8, 11],
    yearMonth: 0,
    yearDay: 1,
    horizonMonths: 12,
    rotationUnit: "occurrence",
    rotationCount: 1,
    useDefaultPool: state.data.pools.some((p) => p.isDefault),
    assignments: [],
  };
  state.activeScheduleId = schedule.id;
  commit(
    { ...state.data, schedules: [...state.data.schedules, schedule] },
    "Schedule created."
  );
  state.view = "schedules";
  render();
}

function onDeleteSchedule() {
  const s = activeSchedule();
  if (!s) return;
  if (!confirm(`Delete schedule “${s.name}”?`)) return;
  const schedules = state.data.schedules.filter((x) => x.id !== s.id);
  state.activeScheduleId = schedules[0]?.id || null;
  commit({ ...state.data, schedules }, "Schedule deleted.");
}

function activeSchedule() {
  return state.data.schedules.find((s) => s.id === state.activeScheduleId) || null;
}

function readScheduleForm() {
  const s = activeSchedule();
  if (!s) return null;
  const form = $("#schedule-form");
  const daysOfMonth = [
    Number(form.dayOfMonth1.value) || 1,
    Number(form.dayOfMonth2.value) || 15,
  ];
  const seasonMonths = $all('input[name="seasonMonth"]:checked', form).map((el) =>
    Number(el.value)
  );
  const poolIds = $all('input[name="schedPool"]:checked', form).map((el) => el.value);
  const useDefaultPool = Boolean(form.useDefaultPool.checked);
  const covered = poolMemberIds(state.data, { poolIds, useDefaultPool });
  const personIds = $all('input[name="schedPerson"]:checked', form)
    .map((el) => el.value)
    .filter((id) => !covered.has(id));

  return {
    ...s,
    name: form.schedName.value.trim() || s.name,
    eventTypeId: form.eventTypeId.value,
    frequency: form.frequency.value,
    slotsPerOccurrence: Math.max(1, Number(form.slotsPerOccurrence.value) || 1),
    startDate: form.startDate.value || s.startDate,
    endDate: form.endDate.value || "",
    avoidConsecutiveSameType: form.avoidConsecutive.checked,
    weekday: Number(form.weekday.value),
    daysOfMonth,
    monthMode: form.monthMode.value || "day",
    monthDay: Number(form.monthDay.value) || 1,
    monthOrdinal: Number(form.monthOrdinal.value) || 1,
    monthWeekday: Number(form.monthWeekday.value) || 0,
    seasonMonths: seasonMonths.length ? seasonMonths : [2, 5, 8, 11],
    yearMonth: Number(form.yearMonth.value) || 0,
    yearDay: Number(form.yearDay.value) || 1,
    horizonMonths: Math.max(1, Number(form.horizonMonths.value) || 12),
    rotationUnit: form.rotationUnit.value || "occurrence",
    rotationCount: Math.max(1, Number(form.rotationCount.value) || 1),
    useDefaultPool,
    poolIds,
    personIds,
  };
}

function onSaveSchedule(e) {
  e.preventDefault();
  const updated = readScheduleForm();
  if (!updated) return;
  commit(
    {
      ...state.data,
      schedules: state.data.schedules.map((x) => (x.id === updated.id ? updated : x)),
    },
    "Schedule saved."
  );
}

function onGenerate(refill) {
  const updated = readScheduleForm();
  if (!updated) return;
  const draft = {
    ...state.data,
    schedules: state.data.schedules.map((x) => (x.id === updated.id ? updated : x)),
  };
  const summary = describeEligibility(draft, updated);
  if (!summary.people.length) {
    alert(summary.note);
    return;
  }
  if (refill && updated.assignments.length) {
    if (!confirm("Regenerate and replace existing assignments for this schedule?")) return;
  }
  const next = autoAssignSchedule(draft, updated.id, { refill });
  const count = next.schedules.find((x) => x.id === updated.id)?.assignments.length || 0;
  commit(next, `Assigned ${count} occurrence(s).`);
}

function onClearAssignments() {
  const s = activeSchedule();
  if (!s) return;
  if (!confirm("Clear all assignments on this schedule?")) return;
  commit(
    {
      ...state.data,
      schedules: state.data.schedules.map((x) =>
        x.id === s.id ? { ...x, assignments: [] } : x
      ),
    },
    "Assignments cleared."
  );
}

function onAssignmentPeopleChange(dates, selectedIds) {
  const updated = readScheduleForm();
  if (!updated) return;
  const targets = new Set(Array.isArray(dates) ? dates : [dates]);
  const spans = generateSpans(updated);
  const assignments = updated.assignments.map((a) => ({ ...a }));
  for (const date of targets) {
    const span = spans.find((item) => item.date === date);
    const endDate = span && span.endDate !== span.date ? span.endDate : "";
    const row = { date, endDate, personIds: selectedIds };
    const idx = assignments.findIndex((a) => a.date === date);
    if (idx >= 0) assignments[idx] = row;
    else assignments.push(row);
  }
  assignments.sort((a, b) => (a.date < b.date ? -1 : 1));
  commit({
    ...state.data,
    schedules: state.data.schedules.map((x) =>
      x.id === updated.id ? { ...updated, assignments } : x
    ),
  });
}

function onAssignSpan() {
  const updated = readScheduleForm();
  if (!updated) return;
  const start = $("#span-start").value;
  const count = Math.max(1, Number($("#span-count").value) || 1);
  const unit = $("#span-unit").value || "month";
  if (!start) {
    alert("Choose a start date for the span.");
    return;
  }
  const personIds = [...$("#span-people").selectedOptions].map((o) => o.value);
  if (!personIds.length) {
    alert("Choose at least one person for this span.");
    return;
  }
  const applied = applyPeopleToSpan(
    updated,
    updated.assignments,
    start,
    count,
    unit,
    personIds
  );
  if (!applied.matched) {
    alert("No occurrences of this schedule fall in that span.");
    return;
  }
  const names = personIds
    .map((id) => state.data.people.find((p) => p.id === id)?.name)
    .filter(Boolean);
  commit(
    {
      ...state.data,
      schedules: state.data.schedules.map((x) =>
        x.id === updated.id ? { ...updated, assignments: applied.assignments } : x
      ),
    },
    `${names.join(", ") || "People"} cover ${applied.matched} occurrence(s) through ${applied.end}.`
  );
}

/* ---------- Data IO ---------- */

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function onExportJson() {
  const blob = new Blob([JSON.stringify(state.data, null, 2)], {
    type: "application/json",
  });
  downloadBlob(`simple_scheduler-${todayIso()}.json`, blob);
  flash("JSON exported.");
}

function onExportIcs() {
  const body = exportIcs(state.data);
  const blob = new Blob([body], { type: "text/calendar;charset=utf-8" });
  downloadBlob(`simple_scheduler-${todayIso()}.ics`, blob);
  flash("Calendar ICS exported.");
}

async function onCopyJson() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(state.data, null, 2));
    flash("JSON copied to clipboard.");
  } catch {
    flash("Could not copy — use Export JSON instead.");
  }
}

function importMode() {
  return $('input[name="importMode"]:checked')?.value || "replace";
}

function onImportJsonFile(e) {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      applyImported(parsed, importMode(), "JSON");
    } catch (err) {
      alert(`Could not import JSON: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

function onImportJsonPaste() {
  const raw = $("#json-paste").value.trim();
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    applyImported(parsed, importMode(), "JSON");
    $("#json-paste").value = "";
  } catch (err) {
    alert(`Could not import JSON: ${err.message}`);
  }
}

function onImportIcsFile(e) {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const mode = importMode();
      const base = mode === "replace" ? emptyState() : state.data;
      const { state: next, stats } = importIcs(String(reader.result), base);
      state.activeScheduleId = next.schedules[0]?.id || null;
      commit(
        next,
        `Imported ${stats.events} ICS event(s) → ${stats.schedules} schedule(s).`
      );
    } catch (err) {
      alert(`Could not import ICS: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

function applyImported(parsed, mode, label) {
  const next = mergeStates(state.data, parsed, mode);
  state.activeScheduleId = next.schedules[0]?.id || null;
  commit(next, `${label} imported (${mode}).`);
}

function onReset() {
  if (!confirm("Erase all simple_scheduler data in this browser?")) return;
  location.hash = "";
  state.activeScheduleId = null;
  commit(emptyState(), "All data cleared.");
}

function flash(msg) {
  state.status = msg;
  renderStatus();
}

/* ---------- Render ---------- */

function render() {
  updateDemoButton();
  renderNav();
  renderStatus();
  renderPeople();
  renderPools();
  renderSchedules();
  renderCalendar();
  renderData();
}

function renderNav() {
  $all(".nav-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.view === state.view);
  });
  for (const [name, el] of Object.entries(els.views)) {
    const active = name === state.view;
    el.hidden = !active;
    el.classList.toggle("is-active", active);
  }
}

function renderStatus() {
  if (!els.status) return;
  const text = $("#global-status-text");
  const message = state.status || "";
  if (!message) {
    clearTimeout(statusTimer);
    statusTimer = null;
    shownStatus = "";
    if (text) text.textContent = "";
    els.status.hidden = true;
    return;
  }
  if (text) text.textContent = message;
  els.status.hidden = false;
  if (message === shownStatus) return;
  shownStatus = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(dismissStatus, STATUS_MS);
}

function renderPeople() {
  const list = $("#people-list");
  const empty = $("#people-empty");
  list.replaceChildren();
  const people = state.data.people;
  empty.hidden = people.length > 0;
  for (const person of people) {
    const li = document.createElement("li");
    li.className = "row-card";
    const main = document.createElement("div");
    main.className = "row-main";
    if (state.editingPersonId === person.id) {
      const editor = document.createElement("div");
      editor.className = "inline-edit";
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 80;
      input.value = person.name;
      input.setAttribute("aria-label", `Name for ${person.name}`);
      const save = document.createElement("button");
      save.type = "button";
      save.className = "btn btn-primary btn-sm";
      save.textContent = "Save";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "btn btn-ghost btn-sm";
      cancel.textContent = "Cancel";
      save.addEventListener("click", () => onRenamePerson(person.id, input.value));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onRenamePerson(person.id, input.value);
        }
      });
      cancel.addEventListener("click", () => {
        state.editingPersonId = null;
        render();
      });
      editor.append(input, save, cancel);
      main.appendChild(editor);
    } else {
      const title = document.createElement("span");
      title.className = "row-title";
      title.textContent = person.name;
      main.appendChild(title);
    }
    const actions = document.createElement("div");
    actions.className = "row-actions";
    if (state.editingPersonId !== person.id) {
      const rename = document.createElement("button");
      rename.type = "button";
      rename.className = "btn btn-ghost btn-sm";
      rename.textContent = "Rename";
      rename.addEventListener("click", () => {
        state.editingPersonId = person.id;
        render();
      });
      actions.appendChild(rename);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-danger btn-sm";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => onDeletePerson(person.id));
    actions.appendChild(remove);
    li.append(main, actions);
    list.appendChild(li);
  }
}

function renderPools() {
  const list = $("#pools-list");
  const empty = $("#pools-empty");
  list.replaceChildren();
  empty.hidden = state.data.pools.length > 0;

  for (const pool of state.data.pools) {
    const article = document.createElement("article");
    article.className = "pool-card";
    const head = document.createElement("div");
    head.className = "pool-head";
    const title = document.createElement("h3");
    title.className = "pool-title";
    if (state.editingPoolId === pool.id) {
      const editor = document.createElement("div");
      editor.className = "inline-edit";
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 80;
      input.value = pool.name;
      input.setAttribute("aria-label", "Pool name");
      const save = document.createElement("button");
      save.type = "button";
      save.className = "btn btn-primary btn-sm";
      save.textContent = "Save";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "btn btn-ghost btn-sm";
      cancel.textContent = "Cancel";
      save.addEventListener("click", () => onRenamePool(pool.id, input.value));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onRenamePool(pool.id, input.value);
        }
      });
      cancel.addEventListener("click", () => {
        state.editingPoolId = null;
        render();
      });
      editor.append(input, save, cancel);
      title.appendChild(editor);
    } else {
      title.textContent = `${pool.name} (${pool.personIds.length})`;
      if (pool.isDefault) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = "Default";
        title.appendChild(badge);
      }
    }
    const actions = document.createElement("div");
    actions.className = "row-actions";
    if (state.editingPoolId !== pool.id) {
      const rename = document.createElement("button");
      rename.type = "button";
      rename.className = "btn btn-ghost btn-sm";
      rename.textContent = "Rename";
      rename.addEventListener("click", () => {
        state.editingPoolId = pool.id;
        render();
      });
      actions.appendChild(rename);
    }
    if (!pool.isDefault) {
      const make = document.createElement("button");
      make.type = "button";
      make.className = "btn btn-secondary btn-sm";
      make.textContent = "Make default";
      make.addEventListener("click", () => onMakeDefaultPool(pool.id));
      actions.appendChild(make);
    }
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-danger btn-sm";
    del.textContent = "Delete";
    del.addEventListener("click", () => onDeletePool(pool.id));
    actions.appendChild(del);
    head.append(title, actions);
    article.appendChild(head);

    const hint = document.createElement("p");
    hint.className = "hint member-hint";
    hint.textContent =
      "Check someone to add them. Uncheck to remove them. Schedules that use this pool pick up the change. Removing someone here leaves past assignments as they are.";
    article.appendChild(hint);

    const members = document.createElement("div");
    members.className = "check-grid";
    if (!state.data.people.length) {
      members.innerHTML = `<p class="empty-hint">Add people first.</p>`;
    } else {
      for (const person of state.data.people) {
        const label = document.createElement("label");
        label.className = "check-item";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = pool.personIds.includes(person.id);
        input.addEventListener("change", () =>
          onTogglePoolMember(pool.id, person.id, input.checked)
        );
        label.appendChild(input);
        label.append(` ${person.name}`);
        members.appendChild(label);
      }
    }
    article.appendChild(members);
    list.appendChild(article);
  }

  const etList = $("#etype-list");
  etList.replaceChildren();
  for (const type of state.data.eventTypes) {
    const li = document.createElement("li");
    li.className = "row-card";
    const main = document.createElement("div");
    main.className = "row-main";
    if (state.editingTypeId === type.id) {
      const editor = document.createElement("div");
      editor.className = "inline-edit";
      const color = document.createElement("input");
      color.type = "color";
      color.value = type.color || "#2f6f5e";
      color.title = "Color";
      const name = document.createElement("input");
      name.type = "text";
      name.maxLength = 60;
      name.value = type.name;
      name.setAttribute("aria-label", "Event type name");
      const description = document.createElement("input");
      description.type = "text";
      description.maxLength = 200;
      description.value = type.description || "";
      description.placeholder = "Optional description";
      description.className = "edit-wide";
      description.setAttribute("aria-label", "Event type description");
      const save = document.createElement("button");
      save.type = "button";
      save.className = "btn btn-primary btn-sm";
      save.textContent = "Save";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "btn btn-ghost btn-sm";
      cancel.textContent = "Cancel";
      const saveEdit = () =>
        onSaveEventType(type.id, {
          name: name.value,
          description: description.value,
          color: color.value,
        });
      save.addEventListener("click", saveEdit);
      name.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveEdit();
        }
      });
      cancel.addEventListener("click", () => {
        state.editingTypeId = null;
        render();
      });
      editor.append(color, name, description, save, cancel);
      main.appendChild(editor);
    } else {
      const swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = type.color;
      const title = document.createElement("span");
      title.className = "row-title";
      title.textContent = type.name;
      main.append(swatch, title);
      if (type.description) {
        const sub = document.createElement("span");
        sub.className = "row-sub";
        sub.textContent = type.description;
        main.appendChild(sub);
      }
    }
    const actions = document.createElement("div");
    actions.className = "row-actions";
    if (state.editingTypeId !== type.id) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-ghost btn-sm";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => {
        state.editingTypeId = type.id;
        render();
      });
      actions.appendChild(edit);
    }
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-danger btn-sm";
    del.textContent = "Delete";
    del.addEventListener("click", () => onDeleteEventType(type.id));
    actions.appendChild(del);
    li.append(main, actions);
    etList.appendChild(li);
  }
}

function renderSchedules() {
  const select = $("#schedule-select");
  const workspace = $("#schedule-workspace");
  const empty = $("#schedules-empty");
  select.replaceChildren();

  if (!state.data.schedules.length) {
    workspace.hidden = true;
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  workspace.hidden = false;

  if (!state.activeScheduleId || !activeSchedule()) {
    state.activeScheduleId = state.data.schedules[0].id;
  }

  for (const s of state.data.schedules) {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.name;
    if (s.id === state.activeScheduleId) opt.selected = true;
    select.appendChild(opt);
  }

  const s = activeSchedule();
  const form = $("#schedule-form");
  form.schedName.value = s.name;
  form.slotsPerOccurrence.value = s.slotsPerOccurrence;
  form.startDate.value = s.startDate;
  form.endDate.value = s.endDate || "";
  form.avoidConsecutive.checked = s.avoidConsecutiveSameType;
  form.weekday.value = String(s.weekday);
  form.dayOfMonth1.value = s.daysOfMonth[0] ?? 1;
  form.dayOfMonth2.value = s.daysOfMonth[1] ?? 15;
  form.monthDay.value = s.monthDay;
  form.monthWeekday.value = String(s.monthWeekday ?? 1);
  form.yearMonth.value = String(s.yearMonth);
  form.yearDay.value = s.yearDay;
  form.horizonMonths.value = s.horizonMonths;
  form.rotationCount.value = s.rotationCount || 1;
  form.useDefaultPool.checked = Boolean(s.useDefaultPool);

  fillSelect(form.frequency, FREQUENCIES, s.frequency);
  fillSelect(form.monthMode, MONTH_MODES, s.monthMode || "day");
  fillSelect(form.monthOrdinal, MONTH_ORDINALS, s.monthOrdinal || 1);
  fillSelect(form.rotationUnit, ROTATION_UNITS, s.rotationUnit || "occurrence");

  const def = defaultPool(state.data);
  const defText = $("#default-pool-text");
  if (def) {
    const names = state.data.people
      .filter((p) => def.personIds.includes(p.id))
      .map((p) => p.name);
    defText.textContent = names.length
      ? `Default pool: ${def.name} (${names.join(", ")})`
      : `Default pool: ${def.name} (empty)`;
  } else {
    defText.textContent = "Default pool (none marked yet)";
  }

  const et = form.eventTypeId;
  et.replaceChildren();
  for (const t of state.data.eventTypes) {
    const opt = document.createElement("option");
    opt.value = t.id;
    opt.textContent = t.name;
    if (t.description) opt.title = t.description;
    if (t.id === s.eventTypeId) opt.selected = true;
    et.appendChild(opt);
  }
  const typeNote = $("#event-type-note");
  const selectedType = state.data.eventTypes.find((t) => t.id === et.value);
  if (typeNote) typeNote.textContent = selectedType?.description || "";
  et.onchange = () => {
    const type = state.data.eventTypes.find((t) => t.id === et.value);
    if (typeNote) typeNote.textContent = type?.description || "";
  };

  // Season checkboxes
  const seasonBox = $("#season-months");
  seasonBox.replaceChildren();
  for (const season of SEASONS) {
    const label = document.createElement("label");
    label.className = "check-item";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "seasonMonth";
    input.value = String(season.month);
    input.checked = s.seasonMonths.includes(season.month);
    label.appendChild(input);
    label.append(` ${season.label}`);
    seasonBox.appendChild(label);
  }

  // People / pools pickers
  const poolBox = $("#sched-pools");
  poolBox.replaceChildren();
  if (!state.data.pools.length) {
    poolBox.innerHTML = `<p class="empty-hint">No pools yet.</p>`;
  } else {
    for (const pool of state.data.pools) {
      const label = document.createElement("label");
      label.className = "check-item";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "schedPool";
      input.value = pool.id;
      input.checked = s.poolIds.includes(pool.id);
      input.addEventListener("change", refreshEligibility);
      const members = state.data.people.filter((p) => pool.personIds.includes(p.id));
      const memberText = members.length
        ? members.map((p) => p.name).join(", ")
        : "empty";
      label.appendChild(input);
      label.append(` ${pool.name} — ${memberText}`);
      if (pool.isDefault) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = "Default";
        label.appendChild(badge);
      }
      poolBox.appendChild(label);
    }
  }

  const personBox = $("#sched-people");
  personBox.replaceChildren();
  if (!state.data.people.length) {
    personBox.innerHTML = `<p class="empty-hint">No people yet.</p>`;
  } else {
    for (const person of state.data.people) {
      const label = document.createElement("label");
      label.className = "check-item";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = "schedPerson";
      input.value = person.id;
      input.checked = s.personIds.includes(person.id);
      input.addEventListener("change", refreshEligibility);
      const text = document.createElement("span");
      text.className = "choice-text";
      text.textContent = person.name;
      label.append(input, text);
      personBox.appendChild(label);
    }
  }

  form.useDefaultPool.onchange = refreshEligibility;
  form.monthMode.onchange = toggleMonthMode;
  form.rotationUnit.onchange = toggleRotation;
  form.rotationCount.oninput = toggleRotation;
  toggleFreqFields(s.frequency);
  form.frequency.onchange = () => toggleFreqFields(form.frequency.value);

  const assignList = $("#assignment-list");
  assignList.replaceChildren();
  const spans = generateSpans(s);
  const groups = groupSpans(s, spans);
  const byDate = new Map(s.assignments.map((a) => [a.date, a]));
  const poolPeople = peopleForSchedule(state.data, s);
  const blockMode = (s.rotationUnit || "occurrence") !== "occurrence";

  let shown = 0;
  const limit = 40;
  for (const group of groups) {
    if (shown >= limit) break;
    const visible = group.spans.slice(0, limit - shown);
    shown += visible.length;
    const sets = visible.map((span) => byDate.get(span.date)?.personIds || []);
    const same = sets.every((ids) => ids.join("|") === sets[0].join("|"));
    const selected = new Set(same ? sets[0] : sets.flat());
    const optionPeople = state.data.people.filter(
      (p) => poolPeople.some((eligible) => eligible.id === p.id) || selected.has(p.id)
    );

    const row = document.createElement("div");
    row.className = blockMode ? "assign-block" : "assign-row";
    if (blockMode) {
      const title = document.createElement("div");
      title.className = "assign-block-title";
      const last = visible[visible.length - 1];
      const first = visible[0];
      title.textContent =
        visible.length === 1
          ? `1 occurrence · ${formatSpan(first)}`
          : `${visible.length} occurrences · ${formatSpan(first)} through ${formatDisplayDate(last.endDate || last.date)}`;
      const dates = document.createElement("div");
      dates.className = "block-dates";
      dates.textContent = visible.map((span) => formatSpan(span)).join(" · ");
      row.append(title, dates);
    } else {
      const label = document.createElement("div");
      label.className = "assign-date";
      label.textContent = formatSpan(visible[0]);
      row.appendChild(label);
    }

    const select = document.createElement("select");
    select.multiple = true;
    select.size = Math.min(6, Math.max(3, optionPeople.length || 3));
    const labelDate = formatSpan(visible[0]);
    select.setAttribute(
      "aria-label",
      blockMode ? `People for ${visible.length} occurrences starting ${labelDate}` : `People for ${labelDate}`
    );
    for (const person of optionPeople) {
      const opt = document.createElement("option");
      opt.value = person.id;
      opt.textContent = person.name;
      opt.selected = selected.has(person.id);
      select.appendChild(opt);
    }
    if (!optionPeople.length) {
      const opt = document.createElement("option");
      opt.disabled = true;
      opt.textContent = "No eligible people";
      select.appendChild(opt);
    }
    const dates = visible.map((span) => span.date);
    select.addEventListener("change", () => {
      const ids = [...select.selectedOptions].map((o) => o.value);
      onAssignmentPeopleChange(dates, ids);
    });
    row.appendChild(select);
    assignList.appendChild(row);
  }
  if (spans.length > shown) {
    const more = document.createElement("p");
    more.className = "empty-hint";
    more.textContent = `Showing first ${shown} of ${spans.length}. Export ICS for the full set.`;
    assignList.appendChild(more);
  }
  refreshEligibility();
}

function fillSelect(select, options, current) {
  select.replaceChildren();
  for (const item of options) {
    const opt = document.createElement("option");
    opt.value = String(item.value);
    opt.textContent = item.label;
    if (String(item.value) === String(current)) opt.selected = true;
    select.appendChild(opt);
  }
}

function toggleFreqFields(frequency) {
  $all("[data-freq]").forEach((el) => {
    const list = el.dataset.freq.split(",");
    el.hidden = !list.includes(frequency);
  });
  toggleMonthMode();
  toggleRotation();
}

function toggleMonthMode() {
  const form = $("#schedule-form");
  if (!form.monthMode) return;
  const frequency = form.frequency.value;
  const mode = form.monthMode.value || "day";
  $all("[data-month-mode]").forEach((el) => {
    el.hidden = frequency !== "monthly" || el.dataset.monthMode !== mode;
  });
  const dayBlock = $('[data-month-day="true"]');
  if (dayBlock && frequency === "monthly") dayBlock.hidden = mode !== "day";
}

function toggleRotation() {
  const form = $("#schedule-form");
  if (!form.rotationUnit) return;
  const perOccurrence = form.rotationUnit.value === "occurrence";
  form.rotationCount.disabled = perOccurrence;
  const slots = $("#slots-label");
  if (slots) slots.textContent = perOccurrence ? "People per occurrence" : "People per block";
  const hint = $("#rotation-hint");
  if (hint && activeSchedule()) hint.textContent = rotationPhrase(readScheduleForm());
}

function refreshEligibility() {
  const draft = readScheduleForm();
  if (!draft) return;
  const summary = describeEligibility(state.data, draft);
  const note = $("#default-pool-note");
  if (note) {
    note.textContent = summary.note;
    note.classList.toggle("is-warn", summary.tone === "warn");
  }
  const meta = $("#assignment-meta");
  if (meta) {
    const count = generateSpans(draft).length;
    meta.textContent = `${count} occurrence(s) in horizon · ${summary.people.length} person(s) eligible · ${frequencyLabel(draft)} · ${rotationPhrase(draft)}`;
  }
  const coveredNote = $("#sched-people-covered");
  let hiddenCount = 0;
  let shownCount = 0;
  for (const input of $all('#sched-people input[name="schedPerson"]')) {
    const covered = summary.viaPool.has(input.value);
    const label = input.parentElement;
    label.hidden = covered;
    if (covered) {
      input.checked = false;
      hiddenCount += 1;
    } else {
      shownCount += 1;
    }
  }
  if (coveredNote) {
    coveredNote.hidden = hiddenCount === 0 || shownCount > 0;
  }
  refreshSpanPeople(summary.people);
}

function refreshSpanPeople(people) {
  const select = $("#span-people");
  if (!select) return;
  const selected = new Set([...select.selectedOptions].map((o) => o.value));
  select.replaceChildren();
  for (const person of people) {
    const opt = document.createElement("option");
    opt.value = person.id;
    opt.textContent = person.name;
    opt.selected = selected.has(person.id);
    select.appendChild(opt);
  }
  if (!people.length) {
    const opt = document.createElement("option");
    opt.disabled = true;
    opt.textContent = "Check a pool with members first";
    select.appendChild(opt);
  }
}

function renderCalendar() {
  const list = $("#calendar-list");
  const empty = $("#calendar-empty");
  list.replaceChildren();
  const events = allEvents(state.data).filter((e) => (e.endDate || e.date) >= todayIso());
  empty.hidden = events.length > 0;

  let currentMonth = "";
  for (const ev of events.slice(0, 80)) {
    const monthKey = ev.date.slice(0, 7);
    if (monthKey !== currentMonth) {
      currentMonth = monthKey;
      const h = document.createElement("h3");
      h.className = "cal-month";
      h.textContent = formatMonth(monthKey);
      list.appendChild(h);
    }
    const item = document.createElement("article");
    item.className = "cal-item";
    item.style.setProperty("--event-color", ev.color);
    const people =
      ev.people
        .map((p) => p.name)
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }))
        .join(", ") || "Unassigned";
    item.innerHTML = `
      <div class="cal-date"></div>
      <div class="cal-body">
        <div class="cal-title"></div>
        <div class="cal-meta"></div>
        <div class="cal-desc"></div>
        <div class="cal-people"></div>
      </div>`;
    item.querySelector(".cal-date").textContent = ev.endDate
      ? `${formatDisplayDate(ev.date)} – ${formatDisplayDate(ev.endDate)}`
      : formatDisplayDate(ev.date);
    item.querySelector(".cal-title").textContent = `${ev.eventTypeName} · ${ev.scheduleName}`;
    const when = ev.when || frequencyLabel(ev.frequency);
    item.querySelector(".cal-meta").textContent =
      ev.rotation && ev.rotation !== "Rotates every occurrence" ? `${when} · ${ev.rotation}` : when;
    item.querySelector(".cal-desc").textContent = ev.description || "";
    item.querySelector(".cal-people").textContent = people;
    list.appendChild(item);
  }
}

function renderData() {
  $("#data-summary").textContent = `${state.data.people.length} people · ${state.data.pools.length} pools · ${state.data.schedules.length} schedules · ${state.data.eventTypes.length} event types`;
}

function formatDisplayDate(iso) {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatSpan(span) {
  if (span.endDate && span.endDate !== span.date) {
    return `${formatDisplayDate(span.date)} – ${formatDisplayDate(span.endDate)}`;
  }
  return formatDisplayDate(span.date);
}

function formatMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function loadAppVersion() {
  fetch("https://api.github.com/repos/" + APP_REPO + "/commits/main")
    .then((res) => {
      if (!res.ok) throw new Error(res.status);
      return res.json();
    })
    .then((commit) => {
      if (!commit.sha) return;
      const el = $("#app-version");
      if (!el) return;
      el.replaceChildren();
      el.append("Version ");
      const a = document.createElement("a");
      a.href = "https://github.com/" + APP_REPO + "/commit/" + commit.sha;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = commit.sha.slice(0, 7);
      el.appendChild(a);
      el.hidden = false;
    })
    .catch(() => {});
}

init();
