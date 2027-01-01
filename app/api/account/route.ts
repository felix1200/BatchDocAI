import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteUserAccountAndData } from "@/lib/account-data";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { confirm?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid confirmation request." }, { status: 400 });
  }
  if (body.confirm !== "DELETE") {
    return NextResponse.json({ error: "Type DELETE to confirm account deletion." }, { status: 400 });
  }

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Secure storage is not configured." }, { status: 503 });
  }

  const result = await deleteUserAccountAndData(admin, user.id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // The auth user is already deleted; local cookie cleanup is best-effort.
  }

  return NextResponse.json({ ok: true, deleted: "account" });
}
