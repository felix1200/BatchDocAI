"use client";

import { FormEvent, useState } from "react";
import type { Provider } from "@supabase/supabase-js";
import type { BatchDocOAuthProvider } from "@/lib/supabase/auth-providers";
import { createClient } from "@/lib/supabase/client";

const socialProviders: { provider: BatchDocOAuthProvider; label: string; className: string }[] = [
  { provider: "google", label: "Continue with Google", className: "social-google" },
  { provider: "facebook", label: "Continue with Facebook", className: "social-facebook" },
  { provider: "apple", label: "Continue with Apple", className: "social-apple" },
  { provider: "azure", label: "Continue with Microsoft", className: "social-microsoft" },
  { provider: "github", label: "Continue with GitHub", className: "social-github" },
  { provider: "linkedin_oidc", label: "Continue with LinkedIn", className: "social-linkedin" },
  { provider: "discord", label: "Continue with Discord", className: "social-discord" },
  { provider: "x", label: "Continue with X", className: "social-x" },
];

export default function LoginForm({ enabledProviders }: { enabledProviders: BatchDocOAuthProvider[] }) {
  const [email,setEmail] = useState("");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      setMessage(error ? error.message : "Check your inbox for the secure sign-in link.");
    } catch {
      setMessage("We could not send the sign-in link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithProvider(provider: BatchDocOAuthProvider) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        // Supabase Auth supports "x"; the pinned supabase-js version predates its Provider union update.
        provider: provider as Provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
        },
      });
      if (error) setMessage(error.message);
    } catch {
      setMessage("This sign-in provider is not configured yet. Please use email sign-in or try another provider.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {enabledProviders.length > 0 && <div className="social-login">
      {socialProviders.filter(item => enabledProviders.includes(item.provider)).map(item => <button
        key={item.provider}
        className={`social-button ${item.className}`}
        type="button"
        disabled={busy}
        onClick={() => signInWithProvider(item.provider)}
      >{item.label}</button>)}
    </div>}
    {enabledProviders.length > 0 && <div className="auth-divider"><span>or continue with email</span></div>}
    <form onSubmit={submit}>
      <label className="field" htmlFor="email">Email address</label>
      <input className="input" id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com" />
      <button className="button submit" type="submit" disabled={busy}>{busy ? "Please wait…" : "Continue with email link"}</button>
    </form>
    {message && <p className="notice" role="status">{message}</p>}
  </>;
}
