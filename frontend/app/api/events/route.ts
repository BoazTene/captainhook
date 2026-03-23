import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/lib/backend-url";

export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date");
  if (!date) {
    return NextResponse.json({ detail: "date query parameter is required." }, { status: 400 });
  }
  const operator = request.nextUrl.searchParams.get("operator") ?? "on";
  const dateTo = request.nextUrl.searchParams.get("date_to");

  const upstreamUrl = getBackendUrl("/api/events");
  upstreamUrl.searchParams.set("date", date);
  upstreamUrl.searchParams.set("operator", operator);
  if (dateTo) {
    upstreamUrl.searchParams.set("date_to", dateTo);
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
  const upstreamUrl = getBackendUrl("/api/events");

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
