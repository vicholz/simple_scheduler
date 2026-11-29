# simple_scheduler

Browser-only people scheduler. Vanilla HTML, CSS, and JavaScript — no build step, no server. Data stays in `localStorage` until you export it.

**Live:** [https://vicholz.github.io/simple_scheduler/](https://vicholz.github.io/simple_scheduler/)

The header shows **Version** plus the short hash of the latest commit on `main`, linked to that commit. It is loaded from the GitHub commits API when the page opens, the same way the other GitHub Pages apps do. There is no package version and no release tag. The data-file `version` field is separate: it is the saved-schedule format, not the label in the header.

## Features

- **People** — add, rename, and remove everyone who can be scheduled. Enter in the name box adds someone and keeps the cursor there for the next name. Opening the People tab focuses that box. A rename shows up on every schedule and assignment. Removing someone takes them off pools and assignments, and leaves the date with whoever is still on it.
- **Status** — confirmation messages sit over the page, close with the ×, and disappear on their own after 10 seconds. They do not move the page.
- **Pools** — reusable groups. Check people to add them, uncheck to remove them. Rename a pool in place. Mark one pool as the **default**.
- **Schedules** — weekly, 2× / month, monthly, quarterly, seasonally, or yearly. Each schedule has its own name, color, optional description, and calendar title. There is no separate event type.
- **Calendar title** — a per-schedule template. The default is `${name}`, which shows the schedule name. Older files that had an event type keep a title like `Host · ${name}` so the calendar still reads the way it used to. The same title is the ICS summary.
- **Monthly patterns** — a day of the month (the 15th), a weekday (the 2nd Tuesday, the last Friday), or the **whole month**
- **Default pool** — check it on a schedule and its members are eligible. Extra people are optional, and only for someone who is not already in a checked pool.
- **Rotation** — every occurrence, or the same people for any number of days, weeks, months, quarters, seasons, or years, then the next people in the pool
- **Span assign** — put one or more people on every occurrence in a stretch (for example all the weekly dates in a month)
- **Calendar** — upcoming assignments across every schedule, including multi-day spans
- **Import / export** — JSON (replace or merge) and calendar **ICS**

Older saved data still loads. Schedules that predate these options stay a single day of the month, rotate every occurrence, and do not use the default pool until you turn that on. Saved event types are not edited anymore: the type name is folded into that schedule’s calendar title (`Host · ${name}`), and its description and color move onto the schedule. After that, the type list is dropped.

## Calendar event title

Each schedule has a **Calendar event title** template. Placeholders use `${token}` and are filled in for the calendar and the ICS summary. The app does not evaluate the text as JavaScript. A token it does not know is left as `${token}`, and the form says so.

| Token | Meaning |
| --- | --- |
| `${name}` | Schedule name |
| `${people}` | Assigned people, comma-separated |
| `${person}`, `${first}` | First assigned person |
| `${count}` | How many people are assigned |
| `${date}` | Start date, `YYYY-MM-DD` |
| `${endDate}` | End date, or the start date for one day |
| `${weekday}` | Weekday of the start date |
| `${month}` | Month name |
| `${year}` | Year |
| `${pool}` | Pools on this schedule |
| `${description}` | Schedule description |
| `${index}`, `${occurrence}` | 1-based occurrence number |

The default for a new schedule is `${name} · ${people}`. A saved template that is still exactly `${name}` (the previous default, with nothing else added) is updated to that. Any other saved template, including one that kept an old event-type prefix such as `Host · ${name}`, is left as it is. A live preview sits under the field.

## Share

On the Schedules tab, **Share** sits next to New and Delete. It copies a link to the schedule selected there, and it is disabled when none is selected. The link’s `data` parameter is that schedule plus the people and pools it needs, gzip-compressed and encoded as URL-safe base64, the same method as the GitHub Pages app template. Opening the link asks before importing. Other local data stays; matching ids are updated.

JSON and ICS import/export are unchanged.

## Google Calendar

Each calendar row has **Add to Google Calendar**. That opens Google’s event template for that one occurrence. No account setup and no server are required.

**Download ICS and open Google import** saves the calendar file and opens Google Calendar’s import page. You pick the file there. A subscribe URL is not possible: the schedule is only in this browser, and Google cannot follow a `data:` link.

Optional direct upload: on the Data tab, save an OAuth client ID (Google Cloud, Web application, this site as a JavaScript origin, scope `https://www.googleapis.com/auth/calendar.events`). Then **Add upcoming events to my Google Calendar** signs in with Google Identity Services and inserts the events from this page. Leave the field blank and that button stays hidden.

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
