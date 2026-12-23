"use client";

import { FormEvent, useEffect, useState } from "react";
import type { Provider } from "@supabase/supabase-js";
import { fetchConfiguredOAuthProviders, type BatchDocOAuthProvider } from "@/lib/supabase/auth-providers";
import { createClient } from "@/lib/supabase/client";

// Never derive the auth callback from window.location.origin: magic links can be
// opened from mail clients, previews, or local development sessions. Production
// must always return to the canonical deployed application URL.
const APP_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://batchdoc-ai.vercel.app").replace(/\/$/, "");
const AUTH_CALLBACK_URL = `${APP_URL}/auth/callback`;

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

export default function LoginForm() {
  const [enabledProviders, setEnabledProviders] = useState<BatchDocOAuthProvider[]>([]);
  const [providerCheckComplete, setProviderCheckComplete] = useState(false);
  const [email,setEmail] = useState("");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = window.setTimeout(() => setEmailCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [emailCooldown]);

  useEffect(() => {
    let active = true;
    fetchConfiguredOAuthProviders().then(providers => {
      if (!active) return;
      setEnabledProviders(providers);
      setProviderCheckComplete(true);
    });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setEmailCooldown(10); setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: AUTH_CALLBACK_URL },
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
          redirectTo: AUTH_CALLBACK_URL,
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
    {providerCheckComplete && enabledProviders.length === 0 && <p className="muted">Social sign-in options will appear here once they are enabled in the authentication settings.</p>}
    {!providerCheckComplete && <p className="muted">Checking available sign-in options…</p>}
    <form onSubmit={submit}>
      <label className="field" htmlFor="email">Email address</label>
      <input className="input" id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com" />
      <button className="button submit" type="submit" disabled={busy || emailCooldown > 0}>{emailCooldown > 0 ? `Please wait (${emailCooldown}s)` : busy ? "Sending link…" : "Continue with email link"}</button>
    </form>
    {message && <p className="notice" role="status">{message}</p>}
  </>;
}
