"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, LockKeyhole, Mail, Ticket } from "lucide-react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { BrandMark } from "@/components/brand-mark";
import { peso, savePendingPlan, schedules, splits, type SignupPlan } from "@/lib/signup-plan";

type AuthFormProps = {
  initialError?: string;
  initialMode?: "sign-in" | "sign-up";
  plan?: SignupPlan | null;
};

export function AuthForm({ initialError, initialMode = "sign-in", plan }: AuthFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [mode, setMode] = useState<"sign-in" | "sign-up">(initialMode);
  const [email, setEmail] = useState("");
  const [passwordEntered, setPasswordEntered] = useState(false);
  const [passwordValid, setPasswordValid] = useState(false);
  const [passwordsMatch, setPasswordsMatch] = useState(false);
  const [hasConfirmation, setHasConfirmation] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initialError ?? "");
  const [busy, setBusy] = useState(false);

  function clearPasswordFields() {
    const form = formRef.current;
    if (!form) return;

    for (const fieldName of ["password", "confirmPassword"]) {
      const field = form.elements.namedItem(fieldName);
      if (field instanceof HTMLInputElement) field.value = "";
    }
    setPasswordEntered(false);
    setPasswordValid(false);
    setPasswordsMatch(false);
    setHasConfirmation(false);
  }

  function updatePasswordFeedback(form: HTMLFormElement) {
    const formData = new FormData(form);
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmPassword") ?? "");

    setPasswordEntered(password.length > 0);
    setPasswordValid(password.length >= 8);
    setHasConfirmation(confirmation.length > 0);
    setPasswordsMatch(confirmation.length > 0 && password === confirmation);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const form = event.currentTarget;
    const formData = new FormData(form);
    const emailValue = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmPassword") ?? "");
    setEmail(emailValue);

    if (mode === "sign-up") {
      if (password.length < 8) {
        setError("Use a password with at least 8 characters.");
        return;
      }
      if (password !== confirmation) {
        setError("Passwords do not match. Check the confirmation field.");
        return;
      }
      if (!acceptedTerms) {
        setError("Review and accept the Terms and Privacy Policy to create an account.");
        return;
      }
    }

    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("Supabase is not configured. Add the public URL and anon key to .env.local.");
        return;
      }

      if (mode === "sign-up") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: emailValue,
          password,
        });
        if (authError) throw authError;
        if (!data.session) throw new Error("Account created, but email confirmation is still enabled. Disable it in Supabase Auth settings.");
        if (plan) savePendingPlan(plan);
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: emailValue,
          password,
        });
        if (authError) throw authError;
        if (!data.session) throw new Error("Sign-in completed without an active session. Please try again.");
      }

      form.reset();
      window.location.replace("/dashboard");
    } catch (caught) {
      const errorMessage = caught instanceof Error ? caught.message : "Authentication failed. Try again.";
      setError(
        mode === "sign-up" && errorMessage.toLowerCase().includes("signup")
          ? `${errorMessage} Enable email sign-ups in your Supabase project's Authentication settings.`
          : errorMessage,
      );
      clearPasswordFields();
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("Supabase is not configured.");
        return;
      }
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/reset`,
      });
      if (resetError) setError(resetError.message);
      else setMessage("If an account exists for this address, a password reset email is on its way.");
    } catch {
      setError("We couldn't reach the authentication service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function changeMode(nextMode: "sign-in" | "sign-up") {
    setMode(nextMode);
    setError("");
    setMessage("");
    clearPasswordFields();
    setAcceptedTerms(false);
  }

  return (
    <main className="auth-page">
      <Link href="/" className="back-link"><ArrowLeft size={17} /> Back to Budyetti</Link>
      <section className="auth-card">
        <div className="brand auth-brand"><BrandMark size={35} /><span>Budyetti</span></div>
        <div className="auth-intro">
          <h1>{mode === "sign-in" ? "Welcome back" : "Create your account"}</h1>
          <p>{mode === "sign-in" ? "Manage your credit cards and statements in one secure place." : "A private place to manage your credit card dues."}</p>
        </div>
        {plan && mode === "sign-up" && <p className="feedback success" style={{ marginBottom: 12 }}>Your {peso(plan.income)} plan ({schedules[plan.schedule].label} paydays, {splits[plan.split].label} split) will be filled in when you create your first budget on this device.</p>}
        <form ref={formRef} onSubmit={submit} className="form-stack">
          <label>Email address
            <span className="input-icon"><Mail size={17} /><input name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></span>
          </label>
          <label>Password
            <span className="input-icon"><LockKeyhole size={17} /><input name="password" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required minLength={8} onChange={() => { if (formRef.current) updatePasswordFeedback(formRef.current); }} placeholder="At least 8 characters" /></span>
          </label>
          {mode === "sign-up" && passwordEntered && (
            <p className={`password-state ${passwordValid ? "valid" : "invalid"}`}>
              {passwordValid && <CheckCircle2 size={14} />}
              {passwordValid ? "Password meets requirements" : "Use at least 8 characters."}
            </p>
          )}
          {mode === "sign-up" && <>
            <label>Confirm password
              <span className="input-icon"><LockKeyhole size={17} /><input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} onChange={() => { if (formRef.current) updatePasswordFeedback(formRef.current); }} placeholder="Enter your password again" /></span>
            </label>
            {hasConfirmation && passwordsMatch && <p className="password-state valid">Passwords match.</p>}
            {hasConfirmation && !passwordsMatch && <p className="password-state invalid">Passwords do not match.</p>}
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
        {mode === "sign-in" && <button className="text-button reset-link" type="button" onClick={resetPassword} disabled={busy}>Forgot password?</button>}
        <div className="auth-switch">
          {mode === "sign-in" ? "New to Budyetti?" : "Already have an account?"}{" "}
          <button className="text-button" type="button" onClick={() => changeMode(mode === "sign-in" ? "sign-up" : "sign-in")}>
            {mode === "sign-in" ? "Create account" : "Sign in"}
          </button>
        </div>
        {mode === "sign-in" && <div className="coauthor-login-entry">
          <span>or</span>
          <p>Have an invite code from a list owner?</p>
          <Link className="button secondary full-width" href="/auth/co-author"><Ticket size={16} /> Join as Grocery Co-author <ArrowRight size={15} /></Link>
          <small>Temporary view &amp; edit access to Grocery Items only</small>
        </div>}
        <p className="privacy-note"><LockKeyhole size={14} /> Your account. Only you can access your records.</p>
      </section>
    </main>
  );
}
