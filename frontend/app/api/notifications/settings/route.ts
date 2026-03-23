import { NextRequest, NextResponse } from "next/server";
import { fetchBackend } from "@/lib/backend-url";

export async function GET() {
  const upstreamResponse = await fetchBackend("/api/notifications/settings", { cache: "no-store" });
  const payload = await upstreamResponse.text();

  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}

export async function PATCH(request: NextRequest) {
  const body = await request.text();
  const upstreamResponse = await fetchBackend("/api/notifications/settings", {
    method: "PATCH",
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
