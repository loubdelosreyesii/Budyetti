"use client";

import { AlertTriangle, ArrowLeft, ArrowRight, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { normalizeAccessCode } from "@/lib/grocery-sharing";
import { BrandMark } from "@/components/brand-mark";

export function CoauthorLogin({ endedMessage = "", initialCode = "" }: { endedMessage?: string; initialCode?: string }) {
  // An invite link (…/auth/co-author?code=ABC234) fills the boxes in; the guest only adds a name.
  const prefilled = normalizeAccessCode(initialCode);
  const [code, setCode] = useState<string[]>(() => Array.from({ length: 6 }, (_, index) => prefilled[index] ?? ""));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(endedMessage);
  const [maxReached, setMaxReached] = useState<{
    cartName: string;
    ownerName: string;
    maxCoauthors: number;
  } | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  function setCharacter(index: number, value: string) {
    const normalized = normalizeAccessCode(value).slice(-1);
    const next = [...code];
    next[index] = normalized;
    setCode(next);
    setMaxReached(null);
    if (normalized && index < 5) inputs.current[index + 1]?.focus();
  }

  function paste(value: string) {
    const normalized = normalizeAccessCode(value);
    if (!normalized) return;
    setCode(Array.from({ length: 6 }, (_, index) => normalized[index] ?? ""));
    inputs.current[Math.min(normalized.length, 6) - 1]?.focus();
  }

  async function join() {
    const accessCode = code.join("");
    if (accessCode.length !== 6) {
      setError("Enter the complete 6-character invite code.");
      return;
    }
    setBusy(true);
    setError("");
    setMaxReached(null);
    try {
      const response = await fetch("/api/grocery-share/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: accessCode, displayName: name }),
      });
      const result = await response.json() as {
        error?: string;
        cartId?: string;
        errorCode?: string;
        cartName?: string;
        ownerName?: string;
        maxCoauthors?: number;
      };
      if (!response.ok) {
        if (result.errorCode === "MAX_COAUTHORS") {
          setMaxReached({
            cartName: result.cartName ?? "this grocery list",
            ownerName: result.ownerName ?? "the owner",
            maxCoauthors: result.maxCoauthors ?? 0,
          });
        } else setError(result.error ?? "This invite code has expired or is invalid.");
        return;
      }
      if (!result.cartId) throw new Error("The shared list could not be opened.");
      window.location.replace(`/shared/groceries/${result.cartId}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The shared list could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-page coauthor-auth-page">
    <Link href="/auth" className="back-link"><ArrowLeft size={17} /> Back to standard login</Link>
    <section className="auth-card coauthor-code-card">
      <div className="brand auth-brand"><BrandMark size={35} /><span>Budyetti</span></div>
      <div className="auth-intro"><h1>Join shared grocery list</h1><p>Enter the 6-character access code shared by the list owner to start collaborating.</p></div>
      {maxReached && <div className="coauthor-limit-error" role="alert">
        <AlertTriangle size={20} />
        <div><strong>Maximum Users Reached</strong><p>The shared code already reached the max users for {maxReached.cartName} shared by {maxReached.ownerName}.</p><small>The owner ({maxReached.ownerName}) set a limit of {maxReached.maxCoauthors} co-authors for this list, and all slots are currently full. Contact {maxReached.ownerName} to increase the limit.</small></div>
      </div>}
      {error && !maxReached && <p className="feedback error" role="alert">{error}</p>}
      <label className="coauthor-name-field">Your name <small>Optional</small><input maxLength={60} autoFocus={prefilled.length === 6} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. John D." /></label>
      <div className={`coauthor-code-fields${maxReached || error ? " invalid" : ""}`} role="group" aria-label="Six character access code">
        {code.map((character, index) => <input
          key={index}
          ref={(element) => { inputs.current[index] = element; }}
          value={character}
          autoFocus={index === 0 && prefilled.length < 6}
          maxLength={6}
          inputMode="text"
          autoComplete="off"
          aria-label={`Access code character ${index + 1}`}
          onChange={(event) => setCharacter(index, event.target.value)}
          onPaste={(event) => { event.preventDefault(); paste(event.clipboardData.getData("text")); }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !code[index] && index > 0) inputs.current[index - 1]?.focus();
            if (event.key === "ArrowLeft" && index > 0) inputs.current[index - 1]?.focus();
            if (event.key === "ArrowRight" && index < 5) inputs.current[index + 1]?.focus();
          }}
        />)}
      </div>
      <p className="coauthor-code-helper">Access codes are uppercase letters and numbers.</p>
      <button className="button primary full-width" type="button" disabled={busy} onClick={() => void join()}>{busy ? "Joining…" : maxReached ? "Try again" : "Join list & start editing"} <ArrowRight size={15} /></button>
      {maxReached && <Link className="button secondary full-width" href="/auth">Back to login</Link>}
      <p className="privacy-note coauthor-privacy"><LockKeyhole size={14} /> Temporary access. Restricted strictly to Grocery Items.</p>
    </section>
  </main>;
}
