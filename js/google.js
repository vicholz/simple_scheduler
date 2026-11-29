/** Google Calendar helpers that work from a static page. */

export const GOOGLE_CALENDAR_IMPORT_URL =
  "https://calendar.google.com/calendar/u/0/r/settings/export";

export const GOOGLE_CLIENT_KEY = "simple_scheduler:googleClientId";

export function googleCalendarTemplateUrl({ title, date, endDate, details }) {
  const start = compactDate(date);
  const inclusiveEnd = endDate && endDate >= date ? endDate : date;
  const exclusiveEnd = compactDate(nextIsoDate(inclusiveEnd));
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title || "Event",
    dates: `${start}/${exclusiveEnd}`,
  });
  if (details) params.set("details", details);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function nextIsoDate(iso) {
  const [year, month, day] = String(iso).split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function compactDate(iso) {
  return String(iso || "").replace(/-/g, "");
}

export function loadGoogleClientId() {
  try {
    return localStorage.getItem(GOOGLE_CLIENT_KEY) || "";
  } catch {
    return "";
  }
}

export function saveGoogleClientId(value) {
  const id = String(value || "").trim();
  if (id) localStorage.setItem(GOOGLE_CLIENT_KEY, id);
  else localStorage.removeItem(GOOGLE_CLIENT_KEY);
  return id;
}

function loadGisScript() {
  if (typeof google !== "undefined" && google.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-gis]");
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Could not load Google sign-in.")), {
        once: true,
      });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.dataset.gis = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Google sign-in."));
    document.head.appendChild(script);
  });
}

function requestAccessToken(clientId) {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "https://www.googleapis.com/auth/calendar.events",
      callback: (response) => {
        if (response.error) reject(new Error(response.error));
        else resolve(response.access_token);
      },
    });
    client.requestAccessToken();
  });
}

/** Insert all-day events into the signed-in Google Calendar. Requires a client ID. */
export async function insertGoogleEvents(clientId, events) {
  if (!clientId) throw new Error("Add a Google OAuth client ID on the Data tab first.");
  await loadGisScript();
  const token = await requestAccessToken(clientId);
  let added = 0;
  for (const event of events) {
    const response = await fetch(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          summary: event.title || "Event",
          description: event.details || "",
          start: { date: event.date },
          end: { date: nextIsoDate(event.endDate && event.endDate >= event.date ? event.endDate : event.date) },
        }),
      }
    );
    if (!response.ok) throw new Error(`Google Calendar returned ${response.status}`);
    added += 1;
  }
  return added;
}
