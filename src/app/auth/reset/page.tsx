"use client";

import { useState } from "react";
import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase is not configured.");
      return;
    }
    setSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) setError(updateError.message);
    else {
      setMessage("Your password has been updated.");
      setPassword("");
    }
    setSaving(false);
  }

  return <main className="auth-page"><section className="auth-card">
    <div className="brand auth-brand"><span className="brand-mark"><LockKeyhole size={21} /></span><span>Budyetti</span></div>
    <div className="auth-intro"><h1>Choose a new password</h1><p>Use at least 8 characters.</p></div>
    <form className="form-stack" onSubmit={submit}>
      <label className="form-field">New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="feedback error" role="alert">{error}</p>}
      {message && <p className="feedback success" role="status">{message}</p>}
      <button className="button primary full-width" type="submit" disabled={saving}>{saving ? "Updating…" : "Update password"}</button>
    </form>
    <div className="auth-switch"><Link href="/auth">Return to sign in</Link></div>
  </section></main>;
}
