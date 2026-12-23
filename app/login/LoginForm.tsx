"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Provider } from "@supabase/supabase-js";
import { fetchConfiguredOAuthProviders, type BatchDocOAuthProvider } from "@/lib/supabase/auth-providers";
import { createClient } from "@/lib/supabase/client";

const APP_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://batchdoc-ai.vercel.app").replace(/\/$/, "");
const AUTH_CALLBACK_URL = `${APP_URL}/auth/callback`;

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

type Mode = "signin" | "signup";

export default function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [enabledProviders, setEnabledProviders] = useState<BatchDocOAuthProvider[]>([]);
  const [providerCheckComplete, setProviderCheckComplete] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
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

  function switchMode(next: Mode) {
    setMode(next);
    setMessage("");
    setPassword("");
    setConfirmPassword("");
  }

  async function signInWithProvider(provider: BatchDocOAuthProvider) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: provider as Provider,
        options: {
          redirectTo: AUTH_CALLBACK_URL,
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

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(normalizedUsername)) {
      setMessage("Username must be 3–24 characters and use only letters, numbers, or underscores.");
      return;
    }
    if (password.length < 8) {
      setMessage("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("The passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: AUTH_CALLBACK_URL,
          data: { username: normalizedUsername },
        },
      });
      if (error) throw error;
      if (data.session) {
        router.replace("/dashboard");
        router.refresh();
      } else {
        setMessage("Account created. Check your email to verify your address, then sign in with your username or email and password.");
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      setMessage(detail.toLowerCase().includes("duplicate") || detail.toLowerCase().includes("unique")
        ? "That username is already in use. Please choose another."
        : detail || "We could not create your account. Please try again.");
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
        options: { emailRedirectTo: AUTH_CALLBACK_URL },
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
        redirectTo: `${APP_URL}/auth/callback?next=/auth/reset-password`,
      });
      setMessage(error ? error.message : "If an account exists for this email, a password reset link has been sent.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="auth-tabs" role="tablist" aria-label="Account access">
      <button type="button" role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "active" : ""} onClick={() => switchMode("signin")}>Sign in</button>
      <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => switchMode("signup")}>Create account</button>
    </div>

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

    {mode === "signin" ? <>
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
    </> : <>
      <div className="auth-divider"><span>create an account</span></div>
      <form onSubmit={signUp}>
        <label className="field" htmlFor="signup-username">Username</label>
        <input className="input" id="signup-username" autoComplete="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" value={username} onChange={event => setUsername(event.target.value)} placeholder="Choose a username" />
        <p className="auth-field-hint">3–24 letters, numbers, or underscores. You can use it to sign in.</p>
        <label className="field" htmlFor="signup-email">Email address</label>
        <input className="input" id="signup-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@company.com" />
        <label className="field" htmlFor="signup-password">Password</label>
        <input className="input" id="signup-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" />
        <label className="field" htmlFor="signup-confirm">Confirm password</label>
        <input className="input" id="signup-confirm" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Enter your password again" />
        <button className="button submit" type="submit" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="auth-field-hint">We’ll send a verification link to your email before your first password sign-in.</p>
      </form>
    </>}
    {message && <p className="notice auth-message" role="status">{message}</p>}
  </>;
}
