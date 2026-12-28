"use client";

import {
  Copy,
  Link2,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  countdown,
  inviteMessage,
  inviteUrl,
  messengerShareUrl,
  type GroceryCoauthor,
  type GroceryShareOwnerState,
} from "@/lib/grocery-sharing";

const durations = [
  [30, "30 Mins"],
  [60, "1 Hour"],
  [120, "2 Hours"],
  [240, "4 Hours"],
  [1440, "24 Hours"],
] as const;

export function GroceryShareControl({
  cartId,
  cartName,
  disabled,
  onCoauthorsChange,
}: {
  cartId: string;
  cartName: string;
  disabled: boolean;
  onCoauthorsChange: (coauthors: GroceryCoauthor[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<GroceryShareOwnerState>({ session: null, coauthors: [] });
  const [duration, setDuration] = useState(60);
  const [maxCoauthors, setMaxCoauthors] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("owner_grocery_share_state", { p_cart_id: cartId });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const next = data as GroceryShareOwnerState;
    setState(next);
    onCoauthorsChange(next.coauthors);
    if (next.session) {
      setDuration(next.session.duration_minutes);
      setMaxCoauthors(next.session.max_coauthors);
    }
  }, [cartId, onCoauthorsChange]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 5000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [load]);

  async function run(
    action: "create" | "update" | "regenerate" | "remove",
    coauthorId = "",
  ) {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't share this cart right now. Please try again later.");
      return;
    }
    setBusy(true);
    setError("");
    const result = action === "create"
      ? await supabase.rpc("create_grocery_share_session", {
          p_cart_id: cartId,
          p_duration_minutes: duration,
          p_max_coauthors: maxCoauthors,
        })
      : action === "update"
        ? await supabase.rpc("update_grocery_share_session", {
            p_cart_id: cartId,
            p_duration_minutes: duration,
            p_max_coauthors: maxCoauthors,
          })
        : action === "regenerate"
          ? await supabase.rpc("regenerate_grocery_share_code", { p_cart_id: cartId })
          : await supabase.rpc("remove_grocery_coauthor", {
              p_cart_id: cartId,
              p_coauthor_id: coauthorId,
            });
    if (result.error) setError(result.error.message);
    else {
      const next = result.data as GroceryShareOwnerState;
      setState(next);
      onCoauthorsChange(next.coauthors);
    }
    setBusy(false);
  }

  function inviteParts() {
    const code = state.session?.access_code ?? "";
    const link = inviteUrl(window.location.origin, code);
    return { link, message: inviteMessage(cartName, code, link) };
  }

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 4000);
  }

  async function copyInviteToMessenger() {
    const { message } = inviteParts();
    try {
      await navigator.clipboard.writeText(message);
      showNotice("Invite copied — paste it into a Messenger chat.");
    } catch {
      showNotice(message);
    }
    window.open("https://www.messenger.com/", "_blank", "noopener");
  }

  /** Phones open the Messenger app; desktop (or a phone without Messenger) copies the invite and opens messenger.com. */
  function shareToMessenger() {
    if (!state.session) return;
    const phone = window.matchMedia("(pointer: coarse)").matches && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!phone) {
      void copyInviteToMessenger();
      return;
    }
    const { link } = inviteParts();
    window.location.href = messengerShareUrl(link);
    // Still here after a moment: Messenger is not installed.
    window.setTimeout(() => {
      if (document.visibilityState === "visible") void copyInviteToMessenger();
    }, 1500);
  }

  async function shareInvite() {
    if (!state.session) return;
    const { link, message } = inviteParts();
    if (navigator.share) {
      try {
        await navigator.share({ title: cartName, text: message, url: link });
      } catch {
        // The share sheet was closed; nothing to do.
      }
      return;
    }
    await navigator.clipboard.writeText(message);
    showNotice("Invite link copied.");
  }

  async function copyCode() {
    if (!state.session) return;
    await navigator.clipboard.writeText(state.session.access_code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const activeCount = state.coauthors.filter((coauthor) => coauthor.status !== "DISCONNECTED").length;
  const remaining = state.session ? countdown(state.session.expires_at, now) : "00:00:00";
  const emptySlots = Math.max(0, maxCoauthors - activeCount);

  return <>
    <button className="button primary small grocery-invite-button" type="button" disabled={disabled} onClick={() => { setOpen(true); setError(""); }}><Users size={14} /> Invite Co-authors {state.session && <span>{activeCount}/{state.session.max_coauthors} Active</span>}</button>
    {open && <div className="grocery-share-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
      <aside className="grocery-share-drawer" role="dialog" aria-modal="true" aria-labelledby="grocery-share-title">
        <div className="grocery-share-header">
          <div><span className="grocery-share-live"><i /> Live • Real-time Sync Active</span><h2 id="grocery-share-title">Invite Co-authors</h2><p>Share {cartName} with temporary Grocery Items access.</p></div>
          <button className="icon-button" disabled={busy} onClick={() => setOpen(false)} aria-label="Close invite panel"><X size={18} /></button>
        </div>
        {error && <p className="feedback error" role="alert">{error}</p>}

        {state.session ? <>
          <section className="grocery-access-card">
            <small>Access code</small>
            <strong>{state.session.access_code}</strong>
            <div><button className="button primary small" disabled={busy} onClick={() => void copyCode()}><Copy size={14} /> {copied ? "Copied" : "Copy Code"}</button><button className="button secondary small grocery-messenger-button" type="button" disabled={busy} onClick={shareToMessenger} aria-label="Share invite on Messenger"><MessageCircle size={14} /> Messenger</button><button className="icon-button" disabled={busy} onClick={() => void shareInvite()} aria-label="Share invite link"><Share2 size={15} /></button></div>
            {notice && <p className="feedback success grocery-share-notice" role="status">{notice}</p>}
            <button className="text-button" disabled={busy} onClick={() => void run("regenerate")}><RefreshCw size={13} /> Regenerate code</button>
          </section>
          <div className="grocery-share-settings">
            <label className="form-field">Session duration<select value={duration} disabled={busy} onChange={(event) => setDuration(Number(event.target.value))}>{durations.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><small>Co-authors will have edit access only within this duration.</small></label>
            <span className="grocery-share-countdown">Time remaining: {remaining}</span>
          </div>
          <div className="grocery-share-limit">
            <div><strong>Max Co-authors</strong><small>({activeCount} of {maxCoauthors} joined)</small></div>
            <span><button className="icon-button" disabled={busy || maxCoauthors <= 1} onClick={() => setMaxCoauthors((value) => Math.max(1, value - 1))} aria-label="Reduce co-author limit"><Minus size={14} /></button><b>{maxCoauthors}</b><button className="icon-button" disabled={busy || maxCoauthors >= 10} onClick={() => setMaxCoauthors((value) => Math.min(10, value + 1))} aria-label="Increase co-author limit"><Plus size={14} /></button></span>
          </div>
          <button className="button secondary full-width" disabled={busy || maxCoauthors < activeCount || (duration === state.session.duration_minutes && maxCoauthors === state.session.max_coauthors)} onClick={() => void run("update")}>{busy ? "Saving…" : "Apply session settings"}</button>
        </> : <section className="grocery-share-start">
          <span><Link2 size={26} /></span><h3>Create a temporary invite</h3><p>Generate a secure 6-character code and invite up to 10 co-authors.</p>
          <label className="form-field">Session duration<select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{durations.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="form-field">Maximum co-authors<input type="number" min="1" max="10" value={maxCoauthors} onChange={(event) => setMaxCoauthors(Math.min(10, Math.max(1, Number(event.target.value) || 1)))} /></label>
          <button className="button primary full-width" disabled={busy} onClick={() => void run("create")}>{busy ? "Creating…" : "Generate invite code"}</button>
        </section>}

        <div className="grocery-restricted-note"><ShieldCheck size={18} /><div><strong>Restricted Access</strong><p>Co-author view is limited strictly to Grocery Items only. No financial or budget data visible.</p></div></div>
        <section className="grocery-coauthors">
          <div><h3>Active Co-authors</h3><span>{activeCount}/{maxCoauthors}</span></div>
          {state.coauthors.map((coauthor) => <div className="grocery-coauthor-row" key={coauthor.id}>
            <span className="grocery-coauthor-avatar">{coauthor.display_name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || <UserRound size={14} />}</span>
            <div><strong>{coauthor.display_name}</strong><small><i className={coauthor.status === "EDITING" ? "editing" : ""} />{coauthor.status === "EDITING" ? "Online • Editing" : coauthor.status === "ONLINE" ? "Online" : "Disconnected"}</small></div>
            <button className="icon-button danger-text" disabled={busy} aria-label={`Remove ${coauthor.display_name}`} onClick={() => void run("remove", coauthor.id)}><X size={14} /></button>
          </div>)}
          {Array.from({ length: emptySlots }, (_, index) => <div className="grocery-coauthor-empty" key={index}><span><UserRound size={14} /></span><small>Empty slot ({index === 0 ? `${emptySlots} ${emptySlots === 1 ? "spot" : "spots"} left` : "available"})</small></div>)}
        </section>
      </aside>
    </div>}
  </>;
}
