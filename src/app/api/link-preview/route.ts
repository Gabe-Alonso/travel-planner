import { NextResponse, type NextRequest } from "next/server";
import { fetchLinkPreview, isBlockedHost } from "@/lib/link-preview";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let target: URL;
  try {
    target = new URL(request.nextUrl.searchParams.get("url") ?? "");
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }
  if (!["http:", "https:"].includes(target.protocol) || isBlockedHost(target.hostname)) {
    return NextResponse.json({ error: "URL not allowed" }, { status: 400 });
  }

  const preview = await fetchLinkPreview(target.toString());
  return NextResponse.json(preview, {
    // Don't let the browser remember a miss, so retrying actually retries.
    headers: { "cache-control": preview.image ? "private, max-age=3600" : "no-store" },
  });
}
