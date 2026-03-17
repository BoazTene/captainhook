import { buildApiUrl } from "./api";

export interface ApiEvent {
  id: number;
  name: string;
  description: string;
  plugin: string | null;
  date: string;
  original_date: string | null;
  repeat: "none" | "daily" | "weekly" | "monthly" | "yearly";
  completed_at: string | null;
  created_at: string;
}

export interface EventPluginResponse {
  event_id: number;
  event_name: string;
  plugin: string;
  task: Record<string, unknown>;
}

export interface CreateEventPayload {
  name: string;
  description: string;
  plugin: string | null;
  date: string;
  repeat: "none" | "daily" | "weekly" | "monthly" | "yearly";
}

function toLocalDateTimeQueryValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}T12:00:00`;
}

export async function fetchEventsForDay(date: Date, signal?: AbortSignal) {
  const params = new URLSearchParams({
    date: toLocalDateTimeQueryValue(date),
  });
  const response = await fetch(buildApiUrl(`/api/v1/events?${params.toString()}`), {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to load events: ${response.status}`);
  }

  return (await response.json()) as ApiEvent[];
}

export async function fetchEventsForMonth(displayMonth: Date, signal?: AbortSignal) {
  const firstDayOfMonth = new Date(
    displayMonth.getFullYear(),
    displayMonth.getMonth(),
    1,
  );
  const lastDayOfMonth = new Date(
    displayMonth.getFullYear(),
    displayMonth.getMonth() + 1,
    0,
  );

  const params = new URLSearchParams({
    date: toLocalDateTimeQueryValue(firstDayOfMonth),
    operator: "between",
    date_to: toLocalDateTimeQueryValue(lastDayOfMonth),
  });

  const response = await fetch(buildApiUrl(`/api/v1/events?${params.toString()}`), {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to load month events: ${response.status}`);
  }

  return (await response.json()) as ApiEvent[];
}

export async function fetchEventPluginDetails(eventId: number, signal?: AbortSignal) {
  const response = await fetch(buildApiUrl(`/api/v1/events/${eventId}/plugin`), {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to load plugin details: ${response.status}`);
  }

  return (await response.json()) as EventPluginResponse;
}

export async function fetchAvailablePlugins(signal?: AbortSignal) {
  const response = await fetch(buildApiUrl("/api/v1/plugins"), {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to load plugins: ${response.status}`);
  }

  return (await response.json()) as string[];
}

export async function setEventCompletion(
  eventId: number,
  completed: boolean,
  occurrenceDate: string,
) {
  const response = await fetch(buildApiUrl(`/api/v1/events/${eventId}/completion`), {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      completed,
      occurrence_date: occurrenceDate,
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to update event completion: ${response.status}`);
  }

  return (await response.json()) as ApiEvent;
}

export async function createEvent(payload: CreateEventPayload) {
  const response = await fetch(buildApiUrl("/api/v1/events"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to create event: ${response.status}`);
  }

  return (await response.json()) as ApiEvent;
}

export async function updateEvent(eventId: number, payload: CreateEventPayload) {
  const response = await fetch(buildApiUrl(`/api/v1/events/${eventId}`), {
    method: "PUT",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to update event: ${response.status}`);
  }

  return (await response.json()) as ApiEvent;
}

export async function deleteEvent(eventId: number) {
  const response = await fetch(buildApiUrl(`/api/v1/events/${eventId}`), {
    method: "DELETE",
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to delete event: ${response.status}`);
  }
}
