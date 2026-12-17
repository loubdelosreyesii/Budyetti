"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ShieldCheck, ShoppingCart, Users } from "lucide-react";
import { peso } from "@/lib/signup-plan";
import { SectionHeading } from "./section-heading";
import { card, container, focusRing, muted, outlineButton, primaryButton, section } from "./ui";

type Item = { id: string; name: string; qty: number; unit: string; price: number; inCart: boolean; version: number };
type Person = "ana" | "marco";

const people: Record<Person, { name: string; role: string; other: Person }> = {
  ana: { name: "Ana", role: "Owner", other: "marco" },
  marco: { name: "Marco", role: "Co-author", other: "ana" },
};
const milk: Item = { id: "milk", name: "Fresh milk", qty: 2, unit: "L", price: 98, inCart: false, version: 0 };
const startingItems = (): Item[] => [
  { id: "rice", name: "Jasmine rice", qty: 5, unit: "kg", price: 58, inCart: true, version: 0 },
  { id: "eggs", name: "Eggs", qty: 1, unit: "tray", price: 245, inCart: false, version: 0 },
  { id: "chicken", name: "Chicken breast", qty: 1.5, unit: "kg", price: 220, inCart: false, version: 0 },
  { id: "bananas", name: "Bananas", qty: 2, unit: "kg", price: 85, inCart: false, version: 0 },
];
const startingLists = () => ({ ana: startingItems(), marco: startingItems() });

/** The newest change to an item wins, so both lists always end up matching. */
function applyChange(list: Item[], item: Item) {
  const found = list.find((entry) => entry.id === item.id);
  if (!found) return [...list, item];
  return list.map((entry) => entry.id === item.id && item.version > entry.version ? item : entry);
}

export function SharedGroceries() {
  const [lists, setLists] = useState(startingLists);
  const [pending, setPending] = useState<Record<Person, string[]>>({ ana: [], marco: [] });
  const [message, setMessage] = useState("Tap any item on either list and watch the other one follow.");
  const version = useRef(0);
  const timers = useRef(new Set<number>());

  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(window.clearTimeout);
  }, []);

  function send(from: Person, change: Item, did: string) {
    const to = people[from].other;
    const item = { ...change, version: ++version.current };
    setLists((value) => ({ ...value, [from]: applyChange(value[from], item) }));
    setPending((value) => ({ ...value, [to]: [...value[to], item.id] }));
    setMessage(`${did} Syncing to ${people[to].name}…`);
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      // Drop one entry only, so a second quick change to the same item still shows as updating.
      setPending((value) => ({ ...value, [to]: value[to].filter((_, index) => index !== value[to].indexOf(item.id)) }));
      setLists((value) => ({ ...value, [to]: applyChange(value[to], item) }));
      if (item.version === version.current) setMessage(`${did} ${people[to].name}'s list is up to date.`);
    }, 1000);
    timers.current.add(timer);
  }

  function reset() {
    timers.current.forEach(window.clearTimeout);
    timers.current.clear();
    setLists(startingLists());
    setPending({ ana: [], marco: [] });
    setMessage("List reset. Both screens match again.");
  }

  return (
    <section id="shared-groceries" aria-labelledby="groceries-title" className={section}>
      <div className={container}>
        <SectionHeading id="groceries-title" title="One list. Every cart in sync.">
          Share a 6-character code—your partner or family joins in seconds, no Budyetti account required.
        </SectionHeading>
        <div className="mx-auto max-w-3xl space-y-4">
          <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
            <div>
              <span className={`block text-xs ${muted}`}>Sample invite code</span>
              <b className="text-2xl tracking-widest">KTN4M7</b>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"><span className="size-2 rounded-full bg-emerald-500" />Live</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 dark:bg-slate-800"><Users size={14} aria-hidden />2 online</span>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {(Object.keys(people) as Person[]).map((person) => {
              const list = lists[person];
              const { name, role, other } = people[person];
              return (
                <section key={person} className={`${card} p-3`} aria-label={`${name}'s list`}>
                  <div className="px-2 pb-2">
                    <h3 className="font-bold">{name}</h3>
                    <p className={`text-xs ${muted}`}>{role} · Online</p>
                  </div>
                  <ul>
                    {list.map((item) => (
                      <li key={item.id} className="border-t border-slate-200 dark:border-slate-800">
                        <button type="button" aria-pressed={item.inCart} onClick={() => send(person, { ...item, inCart: !item.inCart }, item.inCart ? `${name} moved ${item.name} back to pending.` : `${name} put ${item.name} in the cart.`)} className={`flex min-h-14 w-full cursor-pointer items-center justify-between gap-2 px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-950 ${focusRing}`}>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">{item.name}</span>
                            {pending[person].includes(item.id)
                              ? <span className="block text-xs font-medium text-amber-700 dark:text-amber-400">{people[other].name} is updating…</span>
                              : <span className={`block text-xs ${muted}`}>{item.qty} {item.unit} × {peso(item.price)}</span>}
                          </span>
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${item.inCart ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-100 dark:bg-slate-800"}`}>
                            {item.inCart ? <Check size={13} aria-hidden /> : <ShoppingCart size={13} aria-hidden />}{item.inCart ? "In Cart" : "Pending"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className={`flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-200 px-2 pt-3 text-xs dark:border-slate-800 ${muted}`}>
                    <span>{list.filter((item) => item.inCart).length} of {list.length} in cart</span>
                    <span>Total <b className="text-base text-slate-900 dark:text-slate-100">{peso(list.reduce((total, item) => total + item.qty * item.price, 0))}</b></span>
                  </p>
                </section>
              );
            })}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" className={`${primaryButton} cursor-pointer`} disabled={lists.marco.some((item) => item.id === milk.id)} onClick={() => send("marco", milk, `Marco added ${milk.name}.`)}>Add an item as Marco</button>
            <button type="button" className={outlineButton} onClick={reset}>Reset list</button>
          </div>
          <p className={`min-h-5 text-center text-sm ${muted}`} aria-live="polite">{message}</p>
          <p className="flex items-start justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden />
            Co-authors see grocery items only—never your salary or cutoff balances.
          </p>
          <p className="text-center"><Link href="/auth/co-author" className={`rounded text-sm font-semibold text-emerald-700 underline dark:text-emerald-400 ${focusRing}`}>Have a code? Join a list</Link></p>
        </div>
      </div>
    </section>
  );
}
