"use client";

import "@/app/app-styles";
import { useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { BrandMark } from "@/components/brand-mark";

export default function ResetPasswordPage() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't update your password right now. Please try again later.");
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) setError(updateError.message);
      else {
        setMessage("Your password has been updated.");
        form.reset();
      }
    } catch {
      setError("We couldn't update your password. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return <main className="auth-page"><section className="auth-card">
    <div className="brand auth-brand"><BrandMark size={35} /><span>Budyetti</span></div>
    <div className="auth-intro"><h1>Choose a new password</h1><p>Use at least 8 characters.</p></div>
    <form className="form-stack" onSubmit={submit}>
      <label className="form-field">New password<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      {error && <p className="feedback error" role="alert">{error}</p>}
      {message && <p className="feedback success" role="status">{message}</p>}
      <button className="button primary full-width" type="submit" disabled={saving}>{saving ? "Updating…" : "Update password"}</button>
    </form>
    <div className="auth-switch"><Link href="/auth">Return to sign in</Link></div>
  </section></main>;
}
