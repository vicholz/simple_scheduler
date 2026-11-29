# simple_scheduler

Browser-only people scheduler. Vanilla HTML, CSS, and JavaScript — no build step, no server. Data stays in `localStorage` until you export it.

**Live:** [https://vicholz.github.io/simple_scheduler/](https://vicholz.github.io/simple_scheduler/)

The header shows **Version** plus the short hash of the latest commit on `main`, linked to that commit. It is loaded from the GitHub commits API when the page opens, the same way the other GitHub Pages apps do. There is no package version and no release tag. The data-file `version` field is separate: it is the saved-schedule format, not the label in the header.

## Features

- **People** — add, rename, and remove everyone who can be scheduled. Enter in the name box adds someone and keeps the cursor there for the next name. Opening the People tab focuses that box. A rename shows up on every schedule and assignment. Removing someone takes them off pools and assignments, and leaves the date with whoever is still on it.
- **Status** — confirmation messages sit over the page, close with the ×, and disappear on their own after 10 seconds. They do not move the page.
- **Pools** — reusable groups. Check people to add them, uncheck to remove them. Rename a pool in place. Mark one pool as the **default**.
- **Event types** — name, color, and an optional description. Editing the name or description updates every existing event of that type. You can still **avoid scheduling the same person for the same event type twice in a row**.
- **Schedules** — weekly, 2× / month, monthly, quarterly, seasonally, or yearly
- **Monthly patterns** — a day of the month (the 15th), a weekday (the 2nd Tuesday, the last Friday), or the **whole month**
- **Default pool** — check it on a schedule and its members are eligible. Extra people are optional, and only for someone who is not already in a checked pool.
- **Rotation** — every occurrence, or the same people for any number of days, weeks, months, quarters, seasons, or years, then the next people in the pool
- **Span assign** — put one or more people on every occurrence in a stretch (for example all the weekly dates in a month)
- **Calendar** — upcoming assignments across every schedule, including multi-day spans
- **Import / export** — JSON (replace or merge) and calendar **ICS**

Older saved data still loads. Schedules that predate these options stay a single day of the month, rotate every occurrence, and do not use the default pool until you turn that on.

## Default pool

Checking **Default pool** (or any other pool) is enough to fill a schedule. People who are already in a checked pool are hidden from Extra people, and they are stored only once, so the eligible count and the rotation do not list them twice. Uncheck the pool and they show up as extras again.

Someone is left out only when the pool itself has no members. Being on another event does not remove them. If the pool is empty, the schedule says so and tells you to add members or pick extra people.

## Tests

```bash
node --test
```

## Open locally

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).

## Demo

Open with `#demo` (or use the **Demo** control) to load sample people, pools, and schedules with generated assignments.

## License

MIT
