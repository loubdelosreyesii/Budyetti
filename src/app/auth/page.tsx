"use client";

import { useState } from "react";
import { ArrowLeft, CheckCircle2, Leaf, LockKeyhole, Mail } from "lucide-react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function AuthPage() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const passwordValid = password.length >= 8;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (mode === "sign-up") {
      if (!passwordValid) {
        setError("Use a password with at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match. Check the confirmation field.");
        return;
      }
      if (!acceptedTerms) {
        setError("Review and accept the Terms and Privacy Policy to create an account.");
        return;
      }
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase is not configured. Add the public URL and anon key to .env.local.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "sign-up") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        if (!data.session) throw new Error("Account created, but email confirmation is still enabled. Disable it in Supabase Auth settings.");
        window.location.replace("/");
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        if (!data.session) throw new Error("Sign-in completed without an active session. Please try again.");
        window.location.replace("/");
      }
    } catch (caught) {
      const errorMessage = caught instanceof Error ? caught.message : "Authentication failed. Try again.";
      setError(
        mode === "sign-up" && errorMessage.toLowerCase().includes("signup")
          ? `${errorMessage} Enable email sign-ups in your Supabase project's Authentication settings.`
          : errorMessage,
      );
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase is not configured.");
      return;
    }
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setError("");
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/reset`,
    });
    if (resetError) setError(resetError.message);
    else setMessage("If an account exists for this address, a password reset email is on its way.");
  }

  function changeMode(nextMode: "sign-in" | "sign-up") {
    setMode(nextMode);
    setError("");
    setMessage("");
    setPassword("");
    setConfirmPassword("");
    setAcceptedTerms(false);
  }

  return (
    <main className="auth-page">
      <Link href="/" className="back-link"><ArrowLeft size={17} /> Back to Budyetti</Link>
      <section className="auth-card">
        <div className="brand auth-brand"><span className="brand-mark"><Leaf size={22} /></span><span>Budyetti</span></div>
        <div className="auth-intro">
          <h1>{mode === "sign-in" ? "Welcome back" : "Create your account"}</h1>
          <p>{mode === "sign-in" ? "Manage your credit cards and statements in one secure place." : "A private place to manage your credit card dues."}</p>
        </div>
        <form onSubmit={submit} className="form-stack">
          <label>Email address
            <span className="input-icon"><Mail size={17} /><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></span>
          </label>
          <label>Password
            <span className="input-icon"><LockKeyhole size={17} /><input type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></span>
          </label>
          {mode === "sign-up" && password.length > 0 && (
            <p className={`password-state ${passwordValid ? "valid" : "invalid"}`}>
              <CheckCircle2 size={14} /> {passwordValid ? "Password meets requirements" : "Use at least 8 characters."}
            </p>
          )}
          {mode === "sign-up" && <>
            <label>Confirm password
              <span className="input-icon"><LockKeyhole size={17} /><input type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" /></span>
            </label>
            {confirmPassword.length > 0 && <p className={`password-state ${passwordsMatch ? "valid" : "invalid"}`}>{passwordsMatch ? "Passwords match" : "Passwords do not match."}</p>}
            <label className="terms-consent">
              <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} />
              <span>By creating an account, you agree to the <Link href="/terms" target="_blank" rel="noopener noreferrer">Terms</Link> and <Link href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</span>
            </label>
          </>}
          {error && <p className="feedback error" role="alert">{error}</p>}
          {message && <p className="feedback success" role="status">{message}</p>}
          <button className="button primary full-width" type="submit" disabled={busy}>
            {busy ? mode === "sign-up" ? "Creating account…" : "Signing in…" : mode === "sign-in" ? "Sign in" : "Create account"}
          </button>
        </form>
        {mode === "sign-in" && <button className="text-button reset-link" type="button" onClick={resetPassword}>Forgot password?</button>}
        <div className="auth-switch">
          {mode === "sign-in" ? "New to Budyetti?" : "Already have an account?"}{" "}
          <button className="text-button" type="button" onClick={() => changeMode(mode === "sign-in" ? "sign-up" : "sign-in")}>
            {mode === "sign-in" ? "Create account" : "Sign in"}
          </button>
        </div>
        <p className="privacy-note"><LockKeyhole size={14} /> Your account. Only you can access your records.</p>
      </section>
    </main>
  );
}
