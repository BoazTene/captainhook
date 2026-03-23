import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/lib/backend-url";

export async function GET(request: NextRequest) {
  const upstreamUrl = getBackendUrl("/api/notifications/subscriptions");

  const clientId = request.nextUrl.searchParams.get("client_id");
  if (clientId) {
    upstreamUrl.searchParams.set("client_id", clientId);
  }

  const upstreamResponse = await fetch(upstreamUrl.toString(), { cache: "no-store" });
  const payload = await upstreamResponse.text();

  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  const upstreamUrl = getBackendUrl("/api/notifications/subscriptions");

  const upstreamResponse = await fetch(upstreamUrl.toString(), {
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
