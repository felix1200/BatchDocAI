import type { Metadata } from "next";
import LoginForm from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in or create an account",
  description: "Sign in to BatchDoc AI to upload PDF batches, review extracted fields, and export structured data.",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  return <main className="auth-wrap"><section className="auth-card auth-card-wide">
    <div className="eyebrow">BatchDoc AI workspace</div>
    <h1>Welcome to BatchDoc AI</h1>
    <p>Sign in or create an account to securely manage your PDF batches, extracted data, and processing history.</p>
    {deleted === "1" && <p className="notice" role="status">Your account and all associated data have been deleted.</p>}
    <LoginForm />
    <p className="notice auth-free-note">Every account currently gets up to 10 successfully AI-processed PDF pages free per day, resetting at 00:00 UTC. No payment is required. We’ll provide notice before introducing any paid plans or charges.</p>
  </section></main>;
}
