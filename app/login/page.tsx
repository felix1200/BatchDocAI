import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LoginForm from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in or create an account",
  description: "Sign in to BatchDoc AI to upload PDF batches, review extracted fields, and export structured data.",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deleted?: string; error?: string }> }) {
  const { deleted, error } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");

  const authError = error === "auth_callback_failed"
    ? "Your sign-in link is invalid or has expired. Please request a new link or sign in with your password."
    : error
      ? "We could not complete sign-in. Please try again."
      : "";

  return <main className="auth-wrap"><section className="auth-card auth-card-wide">
    <div className="eyebrow">BatchDoc AI workspace</div>
    <h1>Welcome to BatchDoc AI</h1>
    <p>Sign in or create a free account to process PDF batches, review extracted fields, and export structured data.</p>
    {deleted === "1" && <p className="notice" role="status">Your account and all associated data have been deleted.</p>}
    {authError && <p className="notice" role="alert">{authError}</p>}
    <LoginForm />
    <p className="notice auth-free-note">Every account currently gets up to 10 successfully AI-processed PDF pages free per day, resetting at 00:00 UTC. No payment is required. We’ll provide notice before introducing any paid plans or charges.</p>
  </section></main>;
}
