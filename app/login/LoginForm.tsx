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

type AuthMode = "signin" | "signup";

export default function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [enabledProviders, setEnabledProviders] = useState<BatchDocOAuthProvider[]>([]);
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error">("info");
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
      if (active) setEnabledProviders(providers);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  function showMessage(text: string, tone: "info" | "error" = "info") {
    setMessage(text);
    setMessageTone(tone);
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setMessage("");
    setMessageTone("info");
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
          redirectTo: `${getAppUrl()}/auth/callback`,
          queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
        },
      });
      if (error) showMessage("Unable to continue with " + provider + ". Please try another method.", "error");
    } catch {
      showMessage("This provider is temporarily unavailable. Please try another sign-in method.", "error");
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
      if (error) {
        if (/email not confirmed/i.test(error.message)) {
          throw new Error("Please confirm your email address using the link we sent, then sign in.");
        }
        throw new Error("Invalid email or password. If you are new here, create an account or use an email sign-in link.");
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Sign-in failed. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmedEmail = signupEmail.trim();
    if (!trimmedEmail) {
      showMessage("Enter your email address.", "error");
      return;
    }
    if (signupPassword.length < 8) {
      showMessage("Use at least 8 characters for your password.", "error");
      return;
    }
    if (signupPassword !== confirmPassword) {
      showMessage("The passwords do not match.", "error");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password: signupPassword,
        options: { emailRedirectTo: `${getAppUrl()}/auth/callback` },
      });
      if (error) {
        if (/already registered|already exists|user already/i.test(error.message)) {
          showMessage("An account with this email already exists. Sign in instead or reset your password.", "error");
        } else if (/password/i.test(error.message)) {
          showMessage(error.message, "error");
        } else {
          showMessage("We could not create your account right now. Please try again or use an email sign-in link.", "error");
        }
        return;
      }
      if (data.session) {
        router.replace("/dashboard");
        router.refresh();
        return;
      }
      setMode("signin");
      setIdentifier(trimmedEmail);
      showMessage("Account created. Check your inbox to confirm your email address, then sign in.");
    } catch {
      showMessage("We could not create your account right now. Please try again.", "error");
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
      if (error) showMessage(error.message, "error");
      else showMessage("Check your inbox for a secure sign-in link. If you don't see it, check your spam folder.");
    } catch {
      showMessage("We could not send the sign-in link. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (!identifier.includes("@")) {
      showMessage("Enter your account email address above to receive a password reset link.", "error");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(identifier.trim(), {
        redirectTo: `${getAppUrl()}/auth/callback?next=/auth/reset-password`,
      });
      if (error) showMessage(error.message, "error");
      else showMessage("If an account exists for this email, a password reset link has been sent.");
    } catch {
      showMessage("We could not send the reset link. Please try again.", "error");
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
      <div className="auth-divider"><span>or continue with email</span></div>
    </>}

    <div className="auth-tabs" role="tablist" aria-label="Account access">
      <button className={`auth-tab${mode === "signin" ? " auth-tab-active" : ""}`} type="button" role="tab" aria-selected={mode === "signin"} onClick={() => switchMode("signin")}>Sign in</button>
      <button className={`auth-tab${mode === "signup" ? " auth-tab-active" : ""}`} type="button" role="tab" aria-selected={mode === "signup"} onClick={() => switchMode("signup")}>Create account</button>
    </div>

    {mode === "signin" ? <>
      <div className="auth-divider"><span>email magic link</span></div>
      <form onSubmit={sendMagicLink}>
        <label className="field" htmlFor="magic-email">Email address</label>
        <input className="input" id="magic-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@company.com" />
        <button className="button submit button-outline" type="submit" disabled={busy || emailCooldown > 0}>{emailCooldown > 0 ? `Please wait (${emailCooldown}s)` : busy ? "Sending link…" : "Continue with email link"}</button>
      </form>
      <div className="auth-divider"><span>or sign in with password</span></div>
      <form onSubmit={passwordSignIn}>
        <label className="field" htmlFor="login-identifier">Email or username</label>
        <input className="input" id="login-identifier" autoComplete="username" required value={identifier} onChange={event => setIdentifier(event.target.value)} placeholder="you@company.com" />
        <label className="field" htmlFor="login-password">Password</label>
        <div className="password-field">
          <input className="input" id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Your password" />
          <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)}>{showPassword ? "Hide" : "Show"}</button>
        </div>
        <button className="button submit" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <button className="text-action" type="button" disabled={busy} onClick={resetPassword}>Forgot password?</button>
      </form>
      <p className="muted auth-hint">New to BatchDoc AI? <button className="text-action inline-text-action" type="button" onClick={() => switchMode("signup")}>Create a free account</button></p>
    </> : <>
      <p className="muted auth-hint">No credit card required. Create an account to start processing PDF batches.</p>
      <form onSubmit={createAccount}>
        <label className="field" htmlFor="signup-email">Work email</label>
        <input className="input" id="signup-email" type="email" autoComplete="email" required value={signupEmail} onChange={event => setSignupEmail(event.target.value)} placeholder="you@company.com" />
        <label className="field" htmlFor="signup-password">Password</label>
        <div className="password-field">
          <input className="input" id="signup-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} required value={signupPassword} onChange={event => setSignupPassword(event.target.value)} placeholder="At least 8 characters" />
          <button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)}>{showPassword ? "Hide" : "Show"}</button>
        </div>
        <label className="field" htmlFor="signup-confirm">Confirm password</label>
        <input className="input" id="signup-confirm" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Repeat your password" />
        <button className="button submit" type="submit" disabled={busy}>{busy ? "Creating account…" : "Create free account"}</button>
      </form>
      <p className="muted auth-hint">Already have an account? <button className="text-action inline-text-action" type="button" onClick={() => switchMode("signin")}>Sign in</button></p>
      <p className="muted auth-hint">By creating an account, you agree to our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
    </>}

    {message && <p className={`notice auth-message${messageTone === "error" ? " auth-message-error" : ""}`} role={messageTone === "error" ? "alert" : "status"}>{message}</p>}
  </>;
}
