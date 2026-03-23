import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/lib/backend-url";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> },
) {
  const body = await request.text();
  const { eventId } = await context.params;
  const upstreamUrl = getBackendUrl(`/api/events/${eventId}`);

  const upstreamResponse = await fetch(upstreamUrl.toString(), {
    method: "PUT",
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

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ eventId: string }> },
) {
  const { eventId } = await context.params;
  const upstreamUrl = getBackendUrl(`/api/events/${eventId}`);

  const upstreamResponse = await fetch(upstreamUrl.toString(), {
    method: "DELETE",
    cache: "no-store",
  });

  const payload = await upstreamResponse.text();
  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}
