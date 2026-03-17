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

