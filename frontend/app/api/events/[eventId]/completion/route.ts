import { NextRequest, NextResponse } from "next/server";
import { fetchBackend } from "@/lib/backend-url";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> },
) {
  const body = await request.text();
  const { eventId } = await context.params;
  const upstreamResponse = await fetchBackend(`/api/events/${eventId}/completion`, {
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
