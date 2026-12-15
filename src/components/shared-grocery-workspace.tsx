"use client";

import {
  Check,
  Clock3,
  Leaf,
  LogOut,
  PencilLine,
  Plus,
  RefreshCw,
  Search,
  ShoppingBasket,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  countdown,
  type SharedGroceryState,
} from "@/lib/grocery-sharing";
import { groceryItemCategory, type GroceryItemCategory } from "@/lib/grocery-cart";
import { BrandMark } from "@/components/brand-mark";

type Draft = { id: string; name: string; quantity: string; unit: string; unit_price: string };
const emptyDraft: Draft = { id: "", name: "", quantity: "1", unit: "pc", unit_price: "" };

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function periodLabel(start: string, end: string, frequency: string) {
  const format = (value: string) => new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
  return `${frequency.replaceAll("_", " ")} | ${format(start)} – ${format(end)}`;
}

export function SharedGroceryWorkspace({ cartId }: { cartId: string }) {
  const [state, setState] = useState<SharedGroceryState | null>(null);
  const [search, setSearch] = useState("");
  const [itemFilter, setItemFilter] = useState<"All" | "In Cart" | "Pending" | GroceryItemCategory>("All");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [showEditor, setShowEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/grocery-share", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "The shared grocery session is unavailable.");
        if (active) setState(result as SharedGroceryState);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "The shared grocery session is unavailable.");
      });
    const events = new EventSource("/api/grocery-share/events");
    events.addEventListener("state", (event) => {
      try { if (active) setState(JSON.parse((event as MessageEvent).data) as SharedGroceryState); } catch { }
    });
    events.addEventListener("expired", () => {
      if (active) setError("Your temporary editing session has ended.");
      events.close();
    });
    events.onerror = () => {};
    return () => {
      active = false;
      events.close();
    };
  }, []);

  const remaining = state ? countdown(state.expires_at, now) : "00:00:00";
  const expired = Boolean(state && new Date(state.expires_at).getTime() <= now);
  const visibleItems = useMemo(() => (state?.items ?? [])
    .filter((item) =>
      item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
      (itemFilter === "All" ||
        itemFilter === "In Cart" && item.in_cart ||
        itemFilter === "Pending" && !item.in_cart ||
        groceryItemCategory(item.name) === itemFilter),
    ),
  [itemFilter, search, state?.items]);
  const totals = useMemo(() => {
    const items = state?.items ?? [];
    return {
      unique: new Set(items.map((item) => item.name.trim().toLocaleLowerCase())).size,
      units: items.reduce((total, item) => total + Number(item.quantity), 0),
      amount: items.reduce((total, item) => total + Number(item.quantity) * Number(item.unit_price), 0),
    };
  }, [state?.items]);

  useEffect(() => {
    if (!expired) return;
    void fetch("/api/grocery-share", { method: "DELETE" }).finally(() => {
      window.setTimeout(() => window.location.replace("/auth/co-author?ended=1"), 500);
    });
  }, [expired]);

  async function mutate(action: string, item: Record<string, unknown>, message = "") {
    if (expired) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/grocery-share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, item }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The change could not be saved.");
      setState(result as SharedGroceryState);
      if (message) {
        setNotice(message);
        window.setTimeout(() => setNotice(""), 3000);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The change could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function saveItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quantity = Number(draft.quantity);
    const price = Number(draft.unit_price);
    if (!draft.name.trim() || quantity <= 0 || price < 0 || !draft.unit.trim()) {
      setError("Enter an item name, quantity, unit, and valid price.");
      return;
    }
    await mutate(draft.id ? "edit" : "add", {
      ...draft,
      quantity,
      unit_price: price,
      in_cart: false,
    }, draft.id ? "Grocery item updated." : "Grocery item added.");
    setShowEditor(false);
    setDraft(emptyDraft);
  }

  async function leaveSession() {
    await fetch("/api/grocery-share", { method: "DELETE" });
    window.location.replace("/auth/co-author");
  }

  if (!state && error) {
    return <main className="shared-grocery-ended"><Leaf size={30} /><h1>Shared session unavailable</h1><p>{error}</p><button className="button primary" onClick={() => window.location.replace("/auth/co-author")}>Enter invite code</button></main>;
  }
  if (!state) return <main className="loading-screen">Opening shared grocery list…</main>;

  return <main className="shared-grocery-page">
    <header className="shared-grocery-status">
      <span className="brand"><BrandMark size={32} /><span>Budyetti</span></span>
      <span>Shared List • Managed by {state.owner_name}</span>
      <strong><Clock3 size={15} /> Time Remaining: {remaining}</strong>
      <button className="icon-button" aria-label="Leave shared session" title="Leave shared session" disabled={busy} onClick={() => void leaveSession()}><LogOut size={17} /></button>
    </header>

    <div className="shared-grocery-workspace">
      <div className="shared-grocery-title">
        <div><span className="grocery-eyebrow">Shared Grocery List</span><h1>{state.cart.name}</h1><p>Shared by {state.owner_name} • {periodLabel(state.cart.start_date, state.cart.end_date, state.cart.frequency)} • {state.cart.status === "completed" ? "Completed" : "In Progress"}</p></div>
        <button className="button primary" disabled={busy || expired} onClick={() => { setDraft(emptyDraft); setShowEditor(true); }}><Plus size={15} /> Add item</button>
      </div>
      <div className="shared-presence-bar">
        <span className="shared-live-pill"><i /> Live • Real-time Sync Active</span>
        {state.coauthors.map((coauthor) => <span className={coauthor.status === "EDITING" ? "editing" : ""} key={coauthor.id}><i />{coauthor.id === state.coauthor_id ? `You (${coauthor.display_name})` : coauthor.display_name}</span>)}
        <span className="shared-owner-presence"><i /> {state.owner_name} (Owner)</span>
        <strong>{state.coauthors.length}/{state.max_coauthors} Slots Filled</strong>
      </div>
      {(error || notice) && <div className={error ? "budget-error" : "budget-notice"} role={error ? "alert" : "status"}>{error || notice}{error && <button className="icon-button" aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button>}</div>}

      <div className="grocery-toolbar">
        <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search items" aria-label="Search items" /></label>
        <button className="button secondary" disabled={busy || expired} onClick={() => void mutate("presence", {}, "Cart refreshed.")}><RefreshCw size={15} /> Refresh cart</button>
      </div>
      <div className="grocery-filter-strip" aria-label="Filter shared grocery items">
        {(["All", "Produce", "Pantry & Dry Goods", "Dairy & Eggs", "Meat & Poultry", "In Cart", "Pending"] as const).map((filter) =>
          <button type="button" key={filter} className={itemFilter === filter ? "active" : ""} onClick={() => setItemFilter(filter)}>{filter}</button>,
        )}
      </div>

      <section className="panel grocery-items-panel shared-grocery-items">
        {visibleItems.length ? <div className="grocery-table-wrap"><table className="grocery-table"><thead><tr><th>Item</th><th>Category</th><th>Qty</th><th>Unit price</th><th>Subtotal</th><th>In Cart</th><th>Actions</th></tr></thead><tbody>
          {visibleItems.map((item) => {
            const editor = state.coauthors.find((coauthor) => coauthor.active_item_id === item.id && coauthor.id !== state.coauthor_id);
            const ownEdit = state.coauthors.some((coauthor) => coauthor.active_item_id === item.id && coauthor.id === state.coauthor_id);
            const category = groceryItemCategory(item.name);
            return <tr key={item.id} className={item.in_cart ? "purchased-row" : ""}>
              <td data-label="Item"><strong>{item.name}</strong>{editor && <span className="grocery-row-presence">{editor.display_name} is editing…</span>}{ownEdit && <span className="grocery-row-presence own">You are editing…</span>}<span className="grocery-item-mobile-details">{item.quantity} {item.unit} • {money(Number(item.unit_price), state.cart.currency)} each</span></td>
              <td data-label="Category"><span className={`grocery-category-pill ${category.toLocaleLowerCase().replaceAll(/[^a-z]/g, "-")}`}>{category}</span></td>
              <td data-label="Qty">{item.quantity} {item.unit}</td>
              <td data-label="Unit price">{money(Number(item.unit_price), state.cart.currency)}</td>
              <td data-label="Subtotal"><strong>{money(Number(item.quantity) * Number(item.unit_price), state.cart.currency)}</strong></td>
              <td data-label="In Cart"><button
                type="button"
                role="switch"
                aria-checked={item.in_cart}
                className={`grocery-cart-toggle ${item.in_cart ? "checked" : ""}`}
                disabled={busy || expired}
                aria-label={`Mark ${item.name} ${item.in_cart ? "pending" : "in cart"}`}
                onClick={() => void mutate("toggle", { id: item.id })}
              >{item.in_cart ? <Check size={13} /> : <ShoppingCart size={13} />}{item.in_cart ? "In Cart" : "Pending"}</button></td>
              <td data-label="Actions">
                <button className="icon-button" disabled={busy || expired} aria-label={`Edit ${item.name}`} onClick={() => { setDraft({ id: item.id, name: item.name, quantity: String(item.quantity), unit: item.unit, unit_price: String(item.unit_price) }); setShowEditor(true); void mutate("presence", { item_id: item.id }); }}><PencilLine size={14} /> Edit</button>
                <button className="icon-button danger-icon" disabled={busy || expired} aria-label={`Delete ${item.name}`} onClick={() => { if (window.confirm(`Delete ${item.name}?`)) void mutate("delete", { id: item.id }, "Grocery item deleted."); }}><Trash2 size={14} /> Delete</button>
              </td>
            </tr>;
          })}
        </tbody></table></div> : <div className="grocery-items-empty"><ShoppingBasket size={24} /><strong>{search ? "No matching items" : "No grocery items found"}</strong><p>{search ? "Try another search." : "Add the first grocery item for this shared list."}</p></div>}
        <div className="grocery-summary-footer shared-summary-bar"><span><small>Unique items</small><strong>{totals.unique}</strong></span><span><small>Total units</small><strong>{totals.units}</strong></span><span className="shared-summary-mobile-total"><small>Cart total • {totals.unique} items</small><strong>{money(totals.amount, state.cart.currency)}</strong></span><button className="button primary small" disabled={busy || expired} onClick={() => { setNotice("Shared cart is up to date."); window.setTimeout(() => setNotice(""), 3000); }}><Check size={14} /> Update Cart</button></div>
      </section>
    </div>

    {(expired || error.includes("ended")) && <div className="modal-backdrop"><section className="modal-card coauthor-ended-modal" role="alertdialog" aria-modal="true"><h2>Editing session ended</h2><p>Your temporary editing session for {state.cart.name} has ended.</p><button className="button primary" onClick={() => window.location.replace("/auth/co-author?ended=1")}>Enter another invite code</button></section></div>}
    {showEditor && !expired && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { setShowEditor(false); void mutate("presence", {}); } }}><section className="modal-card shared-item-modal" role="dialog" aria-modal="true" aria-labelledby="shared-item-title">
      <div className="modal-heading"><div><h2 id="shared-item-title">{draft.id ? "Edit grocery item" : "Add grocery item"}</h2><p>Changes sync with the owner and other co-authors.</p></div><button className="icon-button" onClick={() => { setShowEditor(false); void mutate("presence", {}); }}><X size={18} /></button></div>
      <form className="form-stack" onSubmit={(event) => void saveItem(event)}>
        <label className="form-field">Item name<input required maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <div className="form-grid"><label className="form-field">Quantity<input required type="number" min="0.001" step="0.001" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} /></label><label className="form-field">Unit<input required maxLength={20} value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} /></label></div>
        <label className="form-field">Unit price ({state.cart.currency})<input required type="number" min="0" step="0.01" value={draft.unit_price} onChange={(event) => setDraft({ ...draft, unit_price: event.target.value })} /></label>
        {error && <p className="feedback error" role="alert">{error}</p>}
        <div className="modal-actions"><button className="button secondary" type="button" disabled={busy} onClick={() => { setShowEditor(false); void mutate("presence", {}); }}>Cancel</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save item"}</button></div>
      </form>
    </section></div>}
    <span className="sr-only">Shared cart identifier {cartId}</span>
  </main>;
}
