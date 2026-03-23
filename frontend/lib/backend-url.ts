const DEFAULT_BACKEND_URL = "http://localhost:8000";

function normalizeBaseUrl(): URL {
  return new URL(process.env.BACKEND_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_BACKEND_URL);
}

function withLeadingSlash(pathname: string): string {
  return pathname.startsWith("/") ? pathname : `/${pathname}`;
}

function stripApiPrefix(pathname: string): string {
  return withLeadingSlash(pathname).replace(/^\/api(?:\/v1)?(?=\/)/, "") || "/";
}

function addApiV1Prefix(pathname: string): string {
  const normalizedPath = stripApiPrefix(pathname);
  return normalizedPath === "/" ? "/api/v1" : `/api/v1${normalizedPath}`;
}

function dedupeUrls(urls: URL[]): URL[] {
  const seen = new Set<string>();

  return urls.filter((url) => {
    const value = url.toString();
    if (seen.has(value)) {
      return false;
    }

    seen.add(value);
    return true;
  });
}

export function getBackendUrlCandidates(pathname: string): URL[] {
  const baseUrl = normalizeBaseUrl();
  const rootUrl = new URL(baseUrl.origin);
  const normalizedPath = withLeadingSlash(pathname);
  const strippedPath = stripApiPrefix(pathname);
  const apiV1Path = addApiV1Prefix(pathname);

  return dedupeUrls([
    new URL(normalizedPath, baseUrl),
    new URL(strippedPath, baseUrl),
    new URL(apiV1Path, baseUrl),
    new URL(normalizedPath, rootUrl),
    new URL(strippedPath, rootUrl),
    new URL(apiV1Path, rootUrl),
  ]);
}

export async function fetchBackend(pathname: string, init?: RequestInit): Promise<Response> {
  const candidates = getBackendUrlCandidates(pathname);
  let lastResponse: Response | null = null;

  for (const [index, candidate] of candidates.entries()) {
    const response = await fetch(candidate.toString(), init);
    if (response.status !== 404 || index === candidates.length - 1) {
      return response;
    }

    lastResponse = response;
  }

  if (lastResponse) {
    return lastResponse;
  }

  throw new Error(`Failed to reach backend for ${pathname}.`);
}
