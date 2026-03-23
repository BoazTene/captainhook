import { NextResponse } from "next/server";
import { fetchBackend } from "@/lib/backend-url";

export async function GET() {
  const upstreamResponse = await fetchBackend("/api/notifications/public-key", { cache: "no-store" });
  const payload = await upstreamResponse.text();

  return new NextResponse(payload, {
    status: upstreamResponse.status,
    headers: { "content-type": upstreamResponse.headers.get("content-type") ?? "application/json" },
  });
}
