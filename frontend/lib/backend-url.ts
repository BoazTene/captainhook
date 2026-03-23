const DEFAULT_BACKEND_URL = "http://localhost:8000";

export function getBackendBaseUrl(): string {
  return process.env.BACKEND_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_BACKEND_URL;
}

export function getBackendUrl(pathname: string): URL {
  const baseUrl = new URL(getBackendBaseUrl());
  const normalizedBaseUrl = baseUrl.toString().endsWith("/")
    ? baseUrl.toString()
    : `${baseUrl.toString()}/`;
  const normalizedPathname = pathname.replace(/^\/+/, "");
  const baseHasPathPrefix = baseUrl.pathname !== "/" && baseUrl.pathname !== "";
  const relativePathname = baseHasPathPrefix
    ? normalizedPathname.replace(/^api\/+/, "")
    : normalizedPathname;

  return new URL(relativePathname, normalizedBaseUrl);
}
