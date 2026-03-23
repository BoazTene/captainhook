import { NextRequest, NextResponse } from "next/server";
import { getBackendUrlCandidates, fetchBackend } from "@/lib/backend-url";

export async function GET(request: NextRequest) {
  const clientId = request.nextUrl.searchParams.get("client_id");
  const candidateUrls = getBackendUrlCandidates("/api/notifications/subscriptions");
  candidateUrls.forEach((url) => {
    if (clientId) {
      url.searchParams.set("client_id", clientId);
    }
  });

  let upstreamResponse = await fetch(candidateUrls[0].toString(), { cache: "no-store" });
  for (let index = 1; upstreamResponse.status === 404 && index < candidateUrls.length; index += 1) {
    upstreamResponse = await fetch(candidateUrls[index].toString(), { cache: "no-store" });
  }
  const payload = await upstreamResponse.text();

  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  const upstreamResponse = await fetchBackend("/api/notifications/subscriptions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    cache: "no-store",
  });

  const payload = await upstreamResponse.text();

  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}
