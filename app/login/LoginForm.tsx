"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Provider } from "@supabase/supabase-js";
import { fetchConfiguredOAuthProviders, type BatchDocOAuthProvider } from "@/lib/supabase/auth-providers";
import { createClient } from "@/lib/supabase/client";

function getAppUrl() {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  if (configured) return configured;
  return typeof window !== "undefined" ? window.location.origin : "https://batchdoc-ai.vercel.app";
}

const socialProviders: { provider: BatchDocOAuthProvider; label: string }[] = [
  { provider: "google", label: "Google" },
  { provider: "apple", label: "Apple" },
  { provider: "facebook", label: "Facebook" },
  { provider: "azure", label: "Microsoft" },
  { provider: "github", label: "GitHub" },
  { provider: "linkedin_oidc", label: "LinkedIn" },
  { provider: "discord", label: "Discord" },
  { provider: "x", label: "X" },
];

export default function LoginForm() {
  const router = useRouter();
  const [enabledProviders, setEnabledProviders] = useState<BatchDocOAuthProvider[]>([]);
  const [providerCheckComplete, setProviderCheckComplete] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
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


  async function signInWithProvider(provider: BatchDocOAuthProvider) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: provider as Provider,
        options: {
          redirectTo: `${getAppUrl()}/auth/callback`,
          queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
        },
      });
      if (error) setMessage("Unable to continue with " + provider + ". Please try another method.");
    } catch {
      setMessage("This provider is temporarily unavailable. Please try another sign-in method.");
    } finally {
      setBusy(false);
    }
  }

  async function passwordSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const value = identifier.trim();
      const signInEmail = value;
      if (!value.includes("@")) {
        const response = await fetch("/api/auth/username-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: value, password }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Invalid username or password.");
        router.replace("/dashboard");
        router.refresh();
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email: signInEmail, password });
      if (error) throw new Error("Invalid email or password. If you have not verified your email, check your inbox.");
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }


  async function sendMagicLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || emailCooldown > 0) return;
    setBusy(true);
    setEmailCooldown(10);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: `${getAppUrl()}/auth/callback` },
      });
      setMessage(error ? error.message : "Check your inbox for the secure sign-in link.");
    } catch {
      setMessage("We could not send the sign-in link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (!identifier.includes("@")) {
      setMessage("Enter your account email address above to receive a password reset link.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(identifier.trim(), {
        redirectTo: `${getAppUrl()}/auth/callback?next=/auth/reset-password`,
      });
      setMessage(error ? error.message : "If an account exists for this email, a password reset link has been sent.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {enabledProviders.length > 0 && <>
      <div className="social-login">
        {socialProviders.filter(item => enabledProviders.includes(item.provider)).map(item =>
          <button key={item.provider} className="social-button" type="button" disabled={busy} onClick={() => signInWithProvider(item.provider)}>
            <span className="social-mark" aria-hidden="true">{item.label.slice(0, 1)}</span>
            Continue with {item.label}
          </button>
        )}
      </div>
      <div className="auth-divider"><span>or use your email</span></div>
    </>}
    {!providerCheckComplete && <p className="muted auth-hint">Loading available sign-in options…</p>}
    {providerCheckComplete && enabledProviders.length === 0 && <p className="muted auth-hint">Social sign-in is not currently enabled for this project.</p>}

<div className="auth-divider"><span>email magic link</span></div>
      <form onSubmit={sendMagicLink}>
        <label className="field" htmlFor="magic-email">Email address</label>
        <input className="input" id="magic-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@company.com" />
        <button className="button submit button-outline" type="submit" disabled={busy || emailCooldown > 0}>{emailCooldown > 0 ? `Please wait (${emailCooldown}s)` : busy ? "Sending link…" : "Continue with email link"}</button>
      </form>
      <div className="auth-divider"><span>or use username and password</span></div>
      <form onSubmit={passwordSignIn}>
        <label className="field" htmlFor="login-identifier">Email or username</label>
        <input className="input" id="login-identifier" autoComplete="username" required value={identifier} onChange={event => setIdentifier(event.target.value)} placeholder="you@company.com or username" />
        <label className="field" htmlFor="login-password">Password</label>
        <div className="password-field">
          <input className="input" id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Your password" />
          <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)}>{showPassword ? "Hide" : "Show"}</button>
        </div>
        <button className="button submit" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in with password"}</button>
        <button className="text-action" type="button" disabled={busy} onClick={resetPassword}>Forgot password?</button>
      </form>

    {message && <p className="notice auth-message" role="status">{message}</p>}
  </>;
}
