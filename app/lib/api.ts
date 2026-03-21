const DEFAULT_API_BASE_URL = "http://localhost:8000";

const configuredApiBaseUrls = [
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim(),
  process.env.EXPO_PUBLIC_API_FALLBACK_BASE_URL?.trim(),
].filter((value): value is string => Boolean(value));

export const API_BASE_URLS =
  configuredApiBaseUrls.length > 0
    ? configuredApiBaseUrls
    : [DEFAULT_API_BASE_URL];

export const API_BASE_URL = API_BASE_URLS[0];

export function buildApiUrl(path: string, baseUrl = API_BASE_URL) {
  return new URL(path, baseUrl).toString();
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

export async function apiFetch(path: string, init?: RequestInit) {
  let lastError: unknown = null;

  for (const baseUrl of API_BASE_URLS) {
    try {
      return await fetch(buildApiUrl(path, baseUrl), init);
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }

      lastError = error;
    }
  }

  throw (
    lastError ??
    new Error("Failed to reach any configured API base URL.")
  );
}
