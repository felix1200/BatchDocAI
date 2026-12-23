"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8 || password !== confirm) {
      setMessage(password.length < 8 ? "Use at least 8 characters." : "The passwords do not match.");
      return;
    }
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setMessage(error.message);
    else {
      setMessage("Password updated. Redirecting to your workspace…");
      router.replace("/dashboard");
      router.refresh();
    }
  }

  return <main className="auth-wrap"><section className="auth-card">
    <div className="eyebrow">Account security</div>
    <h1>Set a new password</h1>
    <p>Choose a new password for your BatchDoc AI account.</p>
    <form onSubmit={submit}>
      <label className="field" htmlFor="new-password">New password</label>
      <input className="input" id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} />
      <label className="field" htmlFor="confirm-password">Confirm new password</label>
      <input className="input" id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={event => setConfirm(event.target.value)} />
      <button className="button submit" type="submit" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
    </form>
    {message && <p className="notice" role="status">{message}</p>}
  </section></main>;
}
