import { NextRequest, NextResponse } from "next/server";
import { normalizeBackendOrigin } from "@/lib/backendUrl";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: { code: string } }
) {
  const { code } = context.params;
  if (!code) {
    return NextResponse.redirect(new URL("/events", request.url), 307);
  }

  try {
    const backendOrigin = normalizeBackendOrigin(process.env.BACKEND_INTERNAL_URL);
    const res = await fetch(
      `${backendOrigin}/api/v1/short-links/public/${encodeURIComponent(code)}`,
      { cache: "no-store", signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) {
      return NextResponse.redirect(new URL("/events", request.url), 307);
    }
    const data = (await res.json()) as { target_path?: string };
    const target = data.target_path || "/events";
    const destination = /^https?:\/\//i.test(target)
      ? target
      : new URL(target, request.url);
    return NextResponse.redirect(destination, 307);
  } catch {
    return NextResponse.redirect(new URL("/events", request.url), 307);
  }
}
