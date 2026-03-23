import { NextRequest, NextResponse } from "next/server";
import { fetchBackend } from "@/lib/backend-url";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ subscriptionId: string }> },
) {
  const { subscriptionId } = await context.params;
  const upstreamResponse = await fetchBackend(`/api/notifications/subscriptions/${subscriptionId}`, {
    method: "DELETE",
    cache: "no-store",
  });
  const payload = await upstreamResponse.text();

  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}
