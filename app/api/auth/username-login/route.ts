import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { username?: unknown; password?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid username or password." }, { status: 400 });
  }
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[a-z0-9_]{3,24}$/.test(username) || password.length < 1 || password.length > 256) {
    return NextResponse.json({ error: "Invalid username or password." }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const { data: profile } = await admin.from("profiles").select("email")
      .eq("username", username).maybeSingle();
    if (!profile?.email) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: profile.email,
      password,
    });
    if (error) return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Sign-in is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
