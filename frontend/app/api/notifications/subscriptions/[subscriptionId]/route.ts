import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/lib/backend-url";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ subscriptionId: string }> },
) {
  const { subscriptionId } = await context.params;
  const upstreamUrl = getBackendUrl(`/api/notifications/subscriptions/${subscriptionId}`);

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
