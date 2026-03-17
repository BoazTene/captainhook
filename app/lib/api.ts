const configuredApiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
  "http://localhost:8000";

export const API_BASE_URL = configuredApiBaseUrl;

export function buildApiUrl(path: string) {
  return new URL(path, API_BASE_URL).toString();
}
