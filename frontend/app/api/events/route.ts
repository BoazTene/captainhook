import { NextRequest, NextResponse } from "next/server";
import { fetchBackend, getBackendUrlCandidates } from "@/lib/backend-url";

export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date");
  if (!date) {
    return NextResponse.json({ detail: "date query parameter is required." }, { status: 400 });
  }
  const operator = request.nextUrl.searchParams.get("operator") ?? "on";
  const dateTo = request.nextUrl.searchParams.get("date_to");

  const candidateUrls = getBackendUrlCandidates("/api/events");
  candidateUrls.forEach((url) => {
    url.searchParams.set("date", date);
    url.searchParams.set("operator", operator);
    if (dateTo) {
      url.searchParams.set("date_to", dateTo);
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
  const upstreamResponse = await fetchBackend("/api/events", {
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
