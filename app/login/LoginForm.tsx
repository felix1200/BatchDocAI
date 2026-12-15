"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm() {
  const [email,setEmail] = useState("");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setMessage(error ? error.message : "Check your inbox for the secure sign-in link.");
    setBusy(false);
  }

  return <form onSubmit={submit}>
    <label className="field" htmlFor="email">Email address</label>
    <input className="input" id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com" />
    <button className="button submit" type="submit" disabled={busy}>{busy ? "Sending link…" : "Continue with email link"}</button>
    {message && <p className="notice" role="status">{message}</p>}
  </form>;
}
