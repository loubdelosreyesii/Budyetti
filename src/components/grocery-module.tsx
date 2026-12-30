"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleHelp,
  ShoppingCart,
  Clock3,
  Copy,
  FileSpreadsheet,
  PencilLine,
  Plus,
  Search,
  ShoppingBasket,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { groceryPurchasePreview } from "@/lib/budget";
import type { Database } from "@/lib/database.types";
import {
  estimateAtLastPrices,
  groceryItemCategory,
  lastPrices,
  priceChange,
  priceKey,
  selectCurrentGroceryCart,
  suggestedItemNames,
  type PriceMemory,
} from "@/lib/grocery-cart";
import {
  normalizeGroceryRows,
  parseGroceryCsv,
  type GroceryImportRow,
} from "@/lib/grocery-import";
import { GroceryShareControl } from "@/components/grocery-share-drawer";
import { SheetHeader } from "@/components/sheet-header";
import type { GroceryCoauthor } from "@/lib/grocery-sharing";

type Cart = Database["public"]["Tables"]["grocery_carts"]["Row"];
type Item = Database["public"]["Tables"]["grocery_items"]["Row"];
type Frequency = Cart["frequency"];
type Screen = "overview" | "create" | "manage" | "reuse" | "history" | "compare";

type CartDraft = {
  name: string;
  frequency: Frequency;
  start_date: string;
  end_date: string;
  currency: string;
  startWith: "empty" | "reuse";
};

type ItemDraft = {
  name: string;
  quantity: string;
  unit: string;
  unit_price: string;
};
type GroceryBudgetStatus = {
  currency: string;
  allocated: number;
  spent: number;
  configured: boolean;
  foreignSpending: { currency: string; amount: number }[];
};

const PREVIEW_KEY = "budyetti-grocery-v1";
const units = ["kg", "pc", "pack", "liter", "bottle"];
const frequencyOptions: { value: Frequency; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Biweekly (every 2 weeks)" },
  { value: "twice_monthly", label: "Twice monthly" },
  { value: "monthly", label: "Monthly" },
  { value: "custom_range", label: "Custom range" },
];

const emptyItemDraft: ItemDraft = {
  name: "",
  quantity: "1",
  unit: "pc",
  unit_price: "",
};

function money(amount: number, currency = "PHP") {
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

function dateLabel(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function shortDate(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(
    new Date(`${value}T00:00:00`),
  );
}

function periodLabel(cart: Cart, separator = "–") {
  return `${frequencyOptions.find((option) => option.value === cart.frequency)?.label.split(" (")[0] ?? cart.frequency} | ${shortDate(cart.start_date)} ${separator} ${shortDate(cart.end_date)}, ${new Date(`${cart.end_date}T00:00:00`).getFullYear()}`;
}

function emptyCartDraft(currentDate: string): CartDraft {
  const end = new Date(`${currentDate}T00:00:00`);
  end.setDate(end.getDate() + 13);
  return {
    name: "",
    frequency: "biweekly",
    start_date: currentDate,
    end_date: localDate(end),
    currency: "PHP",
    startWith: "empty",
  };
}

function localDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function periodEnd(start: string, frequency: Frequency) {
  const date = new Date(`${start}T00:00:00`);
  if (frequency === "daily") date.setDate(date.getDate());
  if (frequency === "weekly") date.setDate(date.getDate() + 6);
  if (frequency === "biweekly") date.setDate(date.getDate() + 13);
  if (frequency === "twice_monthly") {
    if (date.getDate() <= 15) date.setDate(15);
    else date.setMonth(date.getMonth() + 1, 0);
  }
  if (frequency === "monthly") {
    date.setMonth(date.getMonth() + 1);
    date.setDate(0);
  }
  return localDate(date);
}

function summarizeItems(items: Item[]) {
  const names = new Set(items.map((item) => item.name.trim().toLowerCase()));
  return {
    unique: names.size,
    units: items.reduce((total, item) => total + Number(item.quantity), 0),
    total: items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0),
    inCart: items.filter((item) => item.in_cart).length,
  };
}

function sortCarts(carts: Cart[]) {
  return [...carts].sort((left, right) => right.start_date.localeCompare(left.start_date));
}

function isValidImportRow(
  row: GroceryImportRow,
): row is GroceryImportRow & { quantity: number; unit_price: number } {
  return !row.warnings.length &&
    typeof row.quantity === "number" &&
    typeof row.unit_price === "number";
}

export function GroceryModule({
  previewMode,
  currentDate,
  budgetStatus,
  onCartChanged,
  onUpdateBudget,
}: {
  previewMode: boolean;
  currentDate: string;
  budgetStatus?: GroceryBudgetStatus;
  onCartChanged?: () => void;
  onUpdateBudget?: (amount: number) => Promise<void>;
}) {
  const [screen, setScreen] = useState<Screen>("overview");
  const [carts, setCarts] = useState<Cart[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cartDraft, setCartDraft] = useState<CartDraft>(() => emptyCartDraft(currentDate));
  const [showCartEditor, setShowCartEditor] = useState(false);
  const [cartForReuse, setCartForReuse] = useState("");
  const [activeCartId, setActiveCartId] = useState("");
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [showAddItem, setShowAddItem] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importRows, setImportRows] = useState<GroceryImportRow[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importDragging, setImportDragging] = useState(false);
  const [importError, setImportError] = useState("");
  const [itemDraft, setItemDraft] = useState<ItemDraft>(emptyItemDraft);
  const [deleteItem, setDeleteItem] = useState<Item | null>(null);
  const [deleteCart, setDeleteCart] = useState<Cart | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [bulkDeleteMode, setBulkDeleteMode] = useState<"selected" | "all" | null>(null);
  const [showBudgetEditor, setShowBudgetEditor] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [budgetAllocationOverride, setBudgetAllocationOverride] = useState<number | null>(null);
  const [showBudgetWarning, setShowBudgetWarning] = useState(false);
  const [sourceCartId, setSourceCartId] = useState("");
  const [reuseSearch, setReuseSearch] = useState("");
  const [selectedSourceItems, setSelectedSourceItems] = useState<string[]>([]);
  const [sourceQuantities, setSourceQuantities] = useState<Record<string, string>>({});
  const [historySearch, setHistorySearch] = useState("");
  const [historyFrequency, setHistoryFrequency] = useState("all");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyCartId, setHistoryCartId] = useState("");
  const [compareCartIds, setCompareCartIds] = useState<string[]>([]);
  const [compareFrequency, setCompareFrequency] = useState("all");
  const [compareCurrency, setCompareCurrency] = useState("PHP");
  const [compareView, setCompareView] = useState<"cart" | "monthly">("cart");
  const [compareItemName, setCompareItemName] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [shareCoauthors, setShareCoauthors] = useState<GroceryCoauthor[]>([]);
  const importFileInput = useRef<HTMLInputElement>(null);
  const masterItemCheckbox = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError("");
    if (previewMode) {
      try {
        const saved = window.localStorage.getItem(PREVIEW_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { carts?: Cart[]; items?: Item[] };
          setCarts(parsed.carts ?? []);
          setItems(parsed.items ?? []);
        } else {
          setCarts([]);
          setItems([]);
        }
      } catch {
        setError("Could not read the saved grocery preview data from this browser.");
        setLoading(false);
        return false;
      }
      setLoading(false);
      return true;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't load your grocery carts right now. Please try again later.");
      setLoading(false);
      return false;
    }
    const [cartResult, itemResult] = await Promise.all([
      supabase.from("grocery_carts").select("*").order("start_date", { ascending: false }),
      supabase.from("grocery_items").select("*").order("created_at"),
    ]);
    const failure = cartResult.error ?? itemResult.error;
    if (failure) {
      setError(failure.message);
    } else {
      setCarts(cartResult.data ?? []);
      setItems(itemResult.data ?? []);
    }
    setLoading(false);
    return !failure;
  }, [previewMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const activeCarts = useMemo(
    () => sortCarts(carts.filter((cart) => cart.status === "in_progress")),
    [carts],
  );
  const currentCart = useMemo(
    () => selectCurrentGroceryCart(carts, currentDate),
    [carts, currentDate],
  );
  const activeCart = carts.find((cart) => cart.id === activeCartId) ?? currentCart ?? activeCarts[0];
  const activeItems = useMemo(
    () => (activeCart ? items.filter((item) => item.cart_id === activeCart.id) : []),
    [activeCart, items],
  );
  useEffect(() => {
    if (previewMode || !activeCart || screen !== "manage") return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    const refreshItems = async () => {
      const { data, error: refreshError } = await supabase
        .from("grocery_items")
        .select("*")
        .eq("cart_id", activeCart.id)
        .order("created_at");
      if (!refreshError) {
        setItems((current) => [
          ...current.filter((item) => item.cart_id !== activeCart.id),
          ...(data ?? []),
        ]);
      }
    };
    const channel = supabase.channel(`grocery-items-${activeCart.id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "grocery_items",
        filter: `cart_id=eq.${activeCart.id}`,
      }, () => void refreshItems())
      .subscribe();
    const initialRefresh = window.setTimeout(() => void refreshItems(), 0);
    const fallbackRefresh = window.setInterval(() => void refreshItems(), 2500);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(fallbackRefresh);
      void supabase.removeChannel(channel);
    };
  }, [activeCart, previewMode, screen]);
  const totals = useMemo(() => summarizeItems(activeItems), [activeItems]);
  const currentItems = useMemo(
    () => (currentCart ? items.filter((item) => item.cart_id === currentCart.id) : []),
    [currentCart, items],
  );
  const currentTotals = useMemo(() => summarizeItems(currentItems), [currentItems]);
  const previousCarts = useMemo(
    () => sortCarts(carts.filter((cart) => cart.id !== currentCart?.id)),
    [currentCart?.id, carts],
  );
  // Latest price of everything bought in earlier carts, for the item form and cart estimates.
  const priceMemory = useMemo(() => lastPrices(items, carts, activeCart?.id), [activeCart?.id, carts, items]);
  const allPriceMemory = useMemo(() => lastPrices(items, carts), [carts, items]);
  const compareCurrencies = useMemo(
    () => [...new Set(carts.filter((cart) => cart.status === "completed").map((cart) => cart.currency))].sort(),
    [carts],
  );
  const selectedCompareCurrency = compareCurrencies.includes(compareCurrency)
    ? compareCurrency
    : compareCurrencies[0] ?? compareCurrency;
  const historyCarts = useMemo(
    () =>
      sortCarts(carts.filter((cart) => {
        if (historyFrequency !== "all" && cart.frequency !== historyFrequency) return false;
        if (historyFrom && cart.start_date < historyFrom) return false;
        if (historyTo && cart.end_date > historyTo) return false;
        return `${cart.name} ${cart.start_date} ${cart.end_date}`.toLowerCase().includes(historySearch.toLowerCase());
      })),
    [carts, historyFrequency, historyFrom, historySearch, historyTo],
  );
  const selectedHistoryCart = carts.find((cart) => cart.id === historyCartId);
  const historyItems = selectedHistoryCart
    ? items.filter((item) => item.cart_id === selectedHistoryCart.id)
    : [];
  const sourceCart = carts.find((cart) => cart.id === sourceCartId);
  const sourceItems = sourceCart
    ? items.filter((item) =>
        item.cart_id === sourceCart.id &&
        item.name.toLowerCase().includes(reuseSearch.toLowerCase()),
      )
    : [];
  const compareCarts = useMemo(
    () => sortCarts(carts.filter((cart) =>
      compareCartIds.includes(cart.id) &&
      cart.status === "completed" &&
      cart.currency === selectedCompareCurrency &&
      (compareFrequency === "all" || cart.frequency === compareFrequency),
    )),
    [carts, compareCartIds, compareFrequency, selectedCompareCurrency],
  );
  const compareItems = compareCarts.flatMap((cart) =>
    items.filter((item) => item.cart_id === cart.id),
  );
  const selectableCompareItems = [...new Set(compareItems.map((item) => item.name))].sort();
  const filteredActiveItems = activeItems.filter((item) =>
    item.name.toLowerCase().includes(itemSearch.toLowerCase()),
  );
  const selectedActiveItemIds = activeItems
    .filter((item) => selectedItemIds.includes(item.id))
    .map((item) => item.id);
  const allActiveItemsSelected =
    activeItems.length > 0 && selectedActiveItemIds.length === activeItems.length;

  useEffect(() => {
    if (masterItemCheckbox.current) {
      masterItemCheckbox.current.indeterminate =
        selectedActiveItemIds.length > 0 && !allActiveItemsSelected;
    }
  }, [allActiveItemsSelected, selectedActiveItemIds.length]);

  function showMessage(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 4000);
  }

  function refreshBudgetForCompletedCart(cart: Cart) {
    if (cart.status === "completed") onCartChanged?.();
  }

  function openBudgetEditor() {
    if (!budgetStatus) return;
    setBudgetDraft(String(budgetStatus.allocated));
    setShowBudgetEditor(true);
  }

  async function saveBudget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(budgetDraft);
    if (!Number.isFinite(amount) || amount < 0) {
      setError("Enter a valid budget amount of zero or more.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (!previewMode && onUpdateBudget) {
        await onUpdateBudget(amount);
      } else if (!previewMode) {
        throw new Error("Grocery budget editing is unavailable.");
      }
      setBudgetAllocationOverride(amount);
      setShowBudgetEditor(false);
      showMessage("Grocery budget updated.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The grocery budget could not be saved.");
    }
    setSaving(false);
  }

  function storePreview(nextCarts: Cart[], nextItems: Item[]) {
    try {
      window.localStorage.setItem(PREVIEW_KEY, JSON.stringify({ carts: nextCarts, items: nextItems }));
    } catch {
      setError("Could not save grocery preview data in this browser.");
      return false;
    }
    setCarts(nextCarts);
    setItems(nextItems);
    return true;
  }

  async function createCart(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cartDraft.name.trim() || !cartDraft.start_date || !cartDraft.end_date) {
      setError("Enter a cart name and both dates before creating this cart.");
      return;
    }
    if (cartDraft.end_date < cartDraft.start_date) {
      setError("The end date must be on or after the start date.");
      return;
    }
    setSaving(true);
    setError("");
    let created: Cart;
    if (previewMode) {
      created = {
        id: crypto.randomUUID(),
        user_id: "preview",
        name: cartDraft.name.trim(),
        frequency: cartDraft.frequency,
        start_date: cartDraft.start_date,
        end_date: cartDraft.end_date,
        currency: cartDraft.currency,
        status: "in_progress",
        total: 0,
        completed_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (!storePreview([...carts, created], items)) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't create a grocery cart right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        setError(userError?.message ?? "Sign in before creating a grocery cart.");
        setSaving(false);
        return;
      }
      const { data, error: createError } = await supabase
        .from("grocery_carts")
        .insert({
          user_id: user.id,
          name: cartDraft.name.trim(),
          frequency: cartDraft.frequency,
          start_date: cartDraft.start_date,
          end_date: cartDraft.end_date,
          currency: cartDraft.currency,
        })
        .select("*")
        .single();
      if (createError || !data) {
        setError(createError?.message ?? "The cart could not be created.");
        setSaving(false);
        return;
      }
      created = data;
      setCarts((current) => current.some((cart) => cart.id === data.id) ? current : [...current, data]);
    }
    setActiveCartId(created.id);
    setCartDraft(emptyCartDraft(currentDate));
    setSaving(false);
    if (cartDraft.startWith === "reuse" && carts.length) {
      setSourceCartId(cartForReuse || previousCarts[0]?.id || carts[0].id);
      setSelectedSourceItems([]);
      setReuseSearch("");
      setScreen("reuse");
    } else {
      setScreen("manage");
    }
    showMessage("Grocery cart created.");
  }

  function openCreate(sourceId = "") {
    setCartDraft(emptyCartDraft(currentDate));
    setCartForReuse(sourceId);
    setScreen("create");
  }

  function openManage(cart: Cart) {
    setActiveCartId(cart.id);
    setItemSearch("");
    setSelectedItemIds([]);
    setShowCartEditor(false);
    setScreen("manage");
  }

  async function reopenCart(cart: Cart) {
    const ongoing: Cart = {
      ...cart,
      status: "in_progress",
      completed_at: null,
      total: 0,
      updated_at: new Date().toISOString(),
    };
    setSaving(true);
    setError("");
    if (previewMode) {
      if (!storePreview(carts.map((row) => row.id === ongoing.id ? ongoing : row), items)) {
        setSaving(false);
        return false;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't reopen this grocery cart right now. Please try again later.");
        setSaving(false);
        return false;
      }
      const { error: updateError } = await supabase
        .from("grocery_carts")
        .update({
          status: "in_progress",
          completed_at: null,
          total: 0,
        })
        .eq("id", cart.id);
      if (updateError) {
        setError(updateError.message);
        setSaving(false);
        return false;
      }
      setCarts((current) => current.map((row) => row.id === ongoing.id ? ongoing : row));
    }
    setSaving(false);
    onCartChanged?.();
    return true;
  }

  async function openCurrentCart(cart: Cart) {
    if (cart.status === "completed") {
      if (!await reopenCart(cart)) return;
      openManage({ ...cart, status: "in_progress", completed_at: null, total: 0 });
      showMessage("Cart reopened and ready for shopping.");
      return;
    }
    openManage(cart);
  }

  function beginEditCart() {
    if (!activeCart) return;
    setCartDraft({
      name: activeCart.name,
      frequency: activeCart.frequency,
      start_date: activeCart.start_date,
      end_date: activeCart.end_date,
      currency: activeCart.currency,
      startWith: "empty",
    });
    setError("");
    setShowCartEditor(true);
  }

  async function saveCartDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeCart) return;
    const name = cartDraft.name.trim();
    const currency = cartDraft.currency.trim().toUpperCase();
    if (!name || !cartDraft.start_date || !cartDraft.end_date || !/^[A-Z]{3}$/.test(currency)) {
      setError("Enter a cart name, valid dates, and a three-letter currency code.");
      return;
    }
    if (cartDraft.end_date < cartDraft.start_date) {
      setError("The end date must be on or after the start date.");
      return;
    }
    const values = {
      name,
      frequency: cartDraft.frequency,
      start_date: cartDraft.start_date,
      end_date: cartDraft.end_date,
      currency,
    };
    setSaving(true);
    setError("");
    if (previewMode) {
      const updatedCart = { ...activeCart, ...values, updated_at: new Date().toISOString() };
      if (!storePreview(
        carts.map((cart) => cart.id === updatedCart.id ? updatedCart : cart),
        items,
      )) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't edit grocery cart details right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { data, error: updateError } = await supabase
        .from("grocery_carts")
        .update(values)
        .eq("id", activeCart.id)
        .select("*")
        .single();
      if (updateError || !data) {
        setError(updateError?.message ?? "The cart details could not be saved.");
        setSaving(false);
        return;
      }
      setCarts((current) => current.map((cart) => cart.id === data.id ? data : cart));
    }
    setShowCartEditor(false);
    setSaving(false);
    refreshBudgetForCompletedCart(activeCart);
    showMessage("Cart details updated.");
  }

  function openReuse(sourceId = "") {
    if (!activeCart) {
      openCreate(sourceId);
      setCartDraft((draft) => ({ ...draft, startWith: "reuse" }));
      return;
    }
    setSourceCartId(sourceId || previousCarts[0]?.id || "");
    setReuseSearch("");
    setSelectedSourceItems([]);
    setSourceQuantities({});
    setScreen("reuse");
  }

  function beginAddItem() {
    setEditingItem(null);
    setItemDraft(emptyItemDraft);
    setShowAddItem(true);
  }

  function beginEditItem(item: Item) {
    setEditingItem(item);
    setItemDraft({
      name: item.name,
      quantity: String(item.quantity),
      unit: item.unit,
      unit_price: String(item.unit_price),
    });
  }

  async function saveItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeCart) return;
    const quantity = Number(itemDraft.quantity);
    const unitPrice = Number(itemDraft.unit_price);
    if (
      !itemDraft.name.trim() ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(unitPrice) ||
      unitPrice < 0
    ) {
      setError("Enter an item name, a quantity greater than zero, and a valid unit price.");
      return;
    }
    setSaving(true);
    setError("");
    const values = {
      name: itemDraft.name.trim(),
      quantity,
      unit: itemDraft.unit,
      unit_price: unitPrice,
    };
    if (previewMode) {
      const nextItem: Item = {
        id: editingItem?.id ?? crypto.randomUUID(),
        cart_id: activeCart.id,
        ...values,
        in_cart: editingItem?.in_cart ?? false,
        created_at: editingItem?.created_at ?? new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (!storePreview(
        carts,
        editingItem
          ? items.map((item) => item.id === editingItem.id ? nextItem : item)
          : [...items, nextItem],
      )) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't save grocery items right now. Please try again later.");
        setSaving(false);
        return;
      }
      const result = editingItem
        ? await supabase.from("grocery_items").update(values).eq("id", editingItem.id).select("*").single()
        : await supabase.from("grocery_items").insert({ cart_id: activeCart.id, ...values }).select("*").single();
      if (result.error || !result.data) {
        setError(result.error?.message ?? "The grocery item could not be saved.");
        setSaving(false);
        return;
      }
      setItems((current) => editingItem
        ? current.map((item) => item.id === editingItem.id ? result.data : item)
        : [...current, result.data]);
    }
    setSaving(false);
    setEditingItem(null);
    setShowAddItem(false);
    setItemDraft(emptyItemDraft);
    refreshBudgetForCompletedCart(activeCart);
    showMessage(editingItem ? "Item updated." : "Item added.");
  }

  async function confirmDeleteItem() {
    if (!deleteItem) return;
    setSaving(true);
    if (previewMode) {
      if (!storePreview(carts, items.filter((item) => item.id !== deleteItem.id))) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't remove grocery items right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { error: deleteError } = await supabase.from("grocery_items").delete().eq("id", deleteItem.id);
      if (deleteError) {
        setError(deleteError.message);
        setSaving(false);
        return;
      }
      setItems((current) => current.filter((item) => item.id !== deleteItem.id));
    }
    setDeleteItem(null);
    setSaving(false);
    if (activeCart) refreshBudgetForCompletedCart(activeCart);
    showMessage("Item removed.");
  }

  async function confirmBulkDelete() {
    if (!activeCart || !bulkDeleteMode) return;
    const idsToDelete = bulkDeleteMode === "all"
      ? activeItems.map((item) => item.id)
      : selectedActiveItemIds;
    if (!idsToDelete.length) return;

    setSaving(true);
    setError("");
    if (previewMode) {
      if (!storePreview(
        carts,
        items.filter((item) => !idsToDelete.includes(item.id)),
      )) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't remove grocery items right now. Please try again later.");
        setSaving(false);
        return;
      }
      let deleteQuery = supabase
        .from("grocery_items")
        .delete()
        .eq("cart_id", activeCart.id);
      if (bulkDeleteMode === "selected") {
        deleteQuery = deleteQuery.in("id", idsToDelete);
      }
      const { error: deleteError } = await deleteQuery;
      if (deleteError) {
        setError(deleteError.message);
        setSaving(false);
        return;
      }
      setItems((current) => current.filter((item) => !idsToDelete.includes(item.id)));
    }
    setSelectedItemIds((current) => current.filter((id) => !idsToDelete.includes(id)));
    setBulkDeleteMode(null);
    setSaving(false);
    refreshBudgetForCompletedCart(activeCart);
    showMessage(`${idsToDelete.length} grocery ${idsToDelete.length === 1 ? "item" : "items"} removed.`);
  }

  async function toggleInCart(item: Item) {
    if (!activeCart) return;
    const nextInCart = !item.in_cart;
    if (previewMode) {
      if (!storePreview(carts, items.map((row) =>
        row.id === item.id ? { ...row, in_cart: nextInCart } : row,
      ))) return;
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't update grocery items right now. Please try again later.");
      return;
    }
    const { error: updateError } = await supabase
      .from("grocery_items")
      .update({ in_cart: nextInCart })
      .eq("id", item.id);
    if (updateError) setError(updateError.message);
    else setItems((current) => current.map((row) => row.id === item.id ? { ...row, in_cart: nextInCart } : row));
  }

  async function completeCart(proceedDespiteBudget = false) {
    if (!activeCart) return;
    if (!activeItems.length) {
      setError("Add at least one item before completing this cart.");
      return;
    }
    if (
      !proceedDespiteBudget &&
      displayedBudget?.configured &&
      activeCart.currency === displayedBudget.currency
    ) {
      const impact = groceryPurchasePreview(displayedBudget.allocated, displayedBudget.spent, totals.total);
      if (impact.overBy > 0) {
        setShowBudgetWarning(true);
        return;
      }
    }
    setShowBudgetWarning(false);
    setSaving(true);
    setError("");
    if (previewMode) {
      const completed: Cart = {
        ...activeCart,
        status: "completed",
        total: totals.total,
        completed_at: new Date().toISOString(),
      };
      if (!storePreview(carts.map((cart) => cart.id === completed.id ? completed : cart), items)) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't complete this cart right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { error: completeError } = await supabase.rpc("complete_grocery_cart", {
        p_cart_id: activeCart.id,
      });
      if (completeError) {
        setError(completeError.message);
        setSaving(false);
        return;
      }
      const completed: Cart = {
        ...activeCart,
        status: "completed",
        total: Number(totals.total.toFixed(2)),
        completed_at: new Date().toISOString(),
      };
      setCarts((current) => current.map((cart) => cart.id === completed.id ? completed : cart));
    }
    setSaving(false);
    setScreen("overview");
    setActiveCartId("");
    onCartChanged?.();
    showMessage("Cart completed and saved to history.");
  }

  async function setCartStatus(status: Cart["status"]) {
    if (!activeCart || activeCart.status === status) return;
    if (status === "completed") {
      await completeCart();
      return;
    }

    if (await reopenCart(activeCart)) showMessage("Cart marked as in progress.");
  }

  function toggleSourceItem(itemId: string) {
    setSelectedSourceItems((selected) =>
      selected.includes(itemId)
        ? selected.filter((id) => id !== itemId)
        : [...selected, itemId],
    );
  }

  async function copySelectedItems(copyAll = false) {
    if (!activeCart || !sourceCart) return;
    const availableItems = items.filter((item) => item.cart_id === sourceCart.id);
    const selected = availableItems.filter((item) =>
      copyAll || selectedSourceItems.includes(item.id),
    );
    if (!selected.length) {
      setError("Select at least one item to copy.");
      return;
    }
    const payload = selected.map((item) => ({
      name: item.name,
      quantity: Number(sourceQuantities[item.id] ?? item.quantity),
      unit: item.unit,
      unit_price: Number(item.unit_price),
    }));
    if (payload.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) {
      setError("Each copied item needs a quantity greater than zero.");
      return;
    }
    setSaving(true);
    setError("");
    if (previewMode) {
      let nextItems = [...items];
      for (const copy of payload) {
        const existingIndex = nextItems.findIndex(
          (item) => item.cart_id === activeCart.id && item.name.toLowerCase() === copy.name.toLowerCase() && item.unit.toLowerCase() === copy.unit.toLowerCase(),
        );
        if (existingIndex >= 0) {
          nextItems[existingIndex] = {
            ...nextItems[existingIndex],
            quantity: Number(nextItems[existingIndex].quantity) + copy.quantity,
          };
        } else {
          nextItems = [...nextItems, {
            id: crypto.randomUUID(),
            cart_id: activeCart.id,
            ...copy,
            in_cart: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }];
        }
      }
      if (!storePreview(carts, nextItems)) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't reuse grocery items right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { error: copyError } = await supabase.rpc("reuse_grocery_items", {
        p_cart_id: activeCart.id,
        p_items: payload,
      });
      if (copyError) {
        setError(copyError.message);
        setSaving(false);
        return;
      }
      let nextItems = [...items];
      for (const copy of payload) {
        const existingIndex = nextItems.findIndex(
          (item) => item.cart_id === activeCart.id && item.name.toLowerCase() === copy.name.toLowerCase() && item.unit.toLowerCase() === copy.unit.toLowerCase(),
        );
        if (existingIndex >= 0) {
          nextItems[existingIndex] = {
            ...nextItems[existingIndex],
            quantity: Number(nextItems[existingIndex].quantity) + copy.quantity,
          };
        } else {
          nextItems = [...nextItems, {
            id: crypto.randomUUID(),
            cart_id: activeCart.id,
            ...copy,
            in_cart: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }];
        }
      }
      setItems(nextItems);
    }
    setSaving(false);
    setScreen("manage");
    setSelectedSourceItems([]);
    refreshBudgetForCompletedCart(activeCart);
    showMessage(`${payload.length} ${payload.length === 1 ? "item" : "items"} copied. Matching quantities were merged.`);
  }

  async function saveChanges() {
    setSaving(true);
    const refreshed = await loadData();
    setSaving(false);
    if (refreshed) showMessage("Changes saved.");
  }

  async function processImportFile(file: File) {
    setImportLoading(true);
    setImportError("");
    setImportRows([]);
    setImportFileName("");
    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("CSV and Excel files must be 10 MB or smaller.");
      }
      const lowerName = file.name.toLowerCase();
      let rows: string[][];
      if (lowerName.endsWith(".csv")) {
        rows = parseGroceryCsv(await file.text());
      } else if (lowerName.endsWith(".xlsx")) {
        const { parseGroceryXlsx } = await import("@/lib/grocery-xlsx");
        rows = await parseGroceryXlsx(file);
      } else {
        throw new Error("Choose a CSV or Excel (.xlsx) file.");
      }
      const parsed = normalizeGroceryRows(rows, activeItems);
      if (!parsed.length) throw new Error("The file contains a header but no grocery item rows.");
      setImportRows(parsed);
      setImportFileName(file.name);
    } catch (caught) {
      setImportError(caught instanceof Error ? caught.message : "Could not read this grocery file.");
    } finally {
      setImportLoading(false);
      if (importFileInput.current) importFileInput.current.value = "";
    }
  }

  function setImportStrategy(rowId: string, strategy: GroceryImportRow["duplicateStrategy"]) {
    setImportRows((rows) => rows.map((row) =>
      row.id === rowId ? { ...row, duplicateStrategy: strategy } : row,
    ));
  }

  async function importGroceryItems() {
    if (!activeCart) {
      setImportError("Choose a grocery cart before importing items.");
      return;
    }
    const validRows = importRows.filter(isValidImportRow);
    const selectedRows = validRows.filter((row) =>
      !row.duplicateItemId || row.duplicateStrategy !== "skip",
    );
    if (!selectedRows.length) {
      setImportError("Select at least one valid item to import.");
      return;
    }

    setSaving(true);
    setImportError("");
    if (previewMode) {
      let nextItems = [...items];
      for (const row of selectedRows) {
        if (row.duplicateItemId) {
          const index = nextItems.findIndex((item) => item.id === row.duplicateItemId);
          if (index < 0) {
            setImportError(`The existing ${row.name} item is no longer available. Review the file again.`);
            setSaving(false);
            return;
          }
          const existing = nextItems[index];
          nextItems[index] = row.duplicateStrategy === "update"
            ? {
                ...existing,
                name: row.name,
                quantity: row.quantity,
                unit: row.unit,
                unit_price: row.unit_price,
              }
            : {
                ...existing,
                quantity: Number(existing.quantity) + row.quantity,
              };
        } else {
          nextItems = [...nextItems, {
            id: crypto.randomUUID(),
            cart_id: activeCart.id,
            name: row.name,
            quantity: row.quantity,
            unit: row.unit,
            unit_price: row.unit_price,
            in_cart: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }];
        }
      }
      if (!storePreview(carts, nextItems)) {
        setImportError("Could not save grocery preview data in this browser.");
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setImportError("We can't import grocery items right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { error: importError } = await supabase.rpc("import_grocery_items", {
        p_cart_id: activeCart.id,
        p_items: selectedRows.map((row) => ({
          name: row.name,
          quantity: row.quantity,
          unit: row.unit,
          unit_price: row.unit_price,
          duplicate_item_id: row.duplicateItemId,
          duplicate_strategy: row.duplicateItemId ? row.duplicateStrategy : "add",
        })),
      });
      if (importError) {
        setImportError(importError.message);
        setSaving(false);
        return;
      }
      const { data: cartItems, error: refreshError } = await supabase
        .from("grocery_items")
        .select("*")
        .eq("cart_id", activeCart.id)
        .order("created_at");
      if (refreshError) {
        setImportError(`Items were imported, but this cart could not be refreshed: ${refreshError.message}`);
        setSaving(false);
        return;
      }
      if (!cartItems.length) {
        setImportError("The import request succeeded, but no items are visible in this cart. Refresh the page or check cart access before retrying.");
        setSaving(false);
        return;
      }
      setItems((current) => [
        ...current.filter((item) => item.cart_id !== activeCart.id),
        ...cartItems,
      ]);
    }

    setSaving(false);
    setShowImportDialog(false);
    setImportRows([]);
    setImportFileName("");
    setImportDragging(false);
    setImportError("");
    refreshBudgetForCompletedCart(activeCart);
    showMessage(`${selectedRows.length} grocery ${selectedRows.length === 1 ? "item" : "items"} imported successfully.`);
  }

  function closeImportDialog() {
    if (importLoading || saving) return;
    setShowImportDialog(false);
    setImportRows([]);
    setImportFileName("");
    setImportDragging(false);
    setImportError("");
  }

  async function removeCart() {
    if (!deleteCart) return;
    setSaving(true);
    setError("");
    if (previewMode) {
      if (!storePreview(
        carts.filter((cart) => cart.id !== deleteCart.id),
        items.filter((item) => item.cart_id !== deleteCart.id),
      )) {
        setSaving(false);
        return;
      }
    } else {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't delete grocery carts right now. Please try again later.");
        setSaving(false);
        return;
      }
      const { error: deleteError } = await supabase.from("grocery_carts").delete().eq("id", deleteCart.id);
      if (deleteError) {
        setError(deleteError.message);
        setSaving(false);
        return;
      }
      setCarts((current) => current.filter((cart) => cart.id !== deleteCart.id));
      setItems((current) => current.filter((item) => item.cart_id !== deleteCart.id));
    }
    if (historyCartId === deleteCart.id) setHistoryCartId("");
    setDeleteCart(null);
    setSaving(false);
    refreshBudgetForCompletedCart(deleteCart);
    showMessage("Cart and its items deleted.");
  }

  function openHistoryReuse(cart: Cart) {
    if (activeCarts.length) {
      setActiveCartId(activeCarts[0].id);
      setSourceCartId(cart.id);
      setSelectedSourceItems([]);
      setReuseSearch("");
      setScreen("reuse");
      return;
    }
    setCartForReuse(cart.id);
    setCartDraft({ ...emptyCartDraft(currentDate), name: cart.name, frequency: cart.frequency, startWith: "reuse" });
    setScreen("create");
  }

  const compareItemPoints = compareCarts.map((cart) => ({
    cart,
    item: items.find((item) =>
      item.cart_id === cart.id && item.name.toLowerCase() === compareItemName.toLowerCase(),
    ),
  })).filter((point) => point.item).sort((left, right) => left.cart.start_date.localeCompare(right.cart.start_date));
  const latestPrice = compareItemPoints.at(-1)?.item?.unit_price;
  const previousPrice = compareItemPoints.at(-2)?.item?.unit_price;
  const validImportRows = importRows.filter(isValidImportRow);
  const warningRowCount = importRows.filter((row) => row.warnings.length > 0).length;
  const actionableImportCount = validImportRows.filter((row) =>
    !row.duplicateItemId || row.duplicateStrategy !== "skip",
  ).length;
  const displayedBudget = budgetStatus
    ? {
        ...budgetStatus,
        allocated: budgetAllocationOverride !== null
          ? budgetAllocationOverride
          : budgetStatus.allocated,
        configured: budgetStatus.configured || budgetAllocationOverride !== null,
      }
    : undefined;
  const displayedBudgetUsage = displayedBudget?.allocated
    ? displayedBudget.spent / displayedBudget.allocated * 100
    : displayedBudget?.spent
      ? 100
      : 0;
  const groceryBudgetTone = displayedBudgetUsage > 90 ? "over" : displayedBudgetUsage >= 75 ? "near" : "on-track";
  const groceryPurchaseImpact = displayedBudget && activeCart
    ? groceryPurchasePreview(displayedBudget.allocated, displayedBudget.spent, totals.total)
    : null;

  return (
    <div className="page-content grocery-content">
      {error && <div className="grocery-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
      {notice && <div className="grocery-notice" role="status"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={14} /></button></div>}

      {screen === "overview" && <>
        <div className="page-heading grocery-heading">
          <div><h1>Groceries</h1><p>Plan and track your grocery shopping.</p></div>
          <button className="button primary" onClick={() => openCreate()}><Plus size={16} /> New cart</button>
        </div>
        {displayedBudget && <section className={`panel grocery-budget-card ${groceryBudgetTone}`}>
          <div className="panel-heading">
            <div><div className="section-title"><ShoppingBasket size={17} /><h2>Grocery budget</h2></div><p>{displayedBudget.configured ? `Monthly budget · ${displayedBudget.currency}` : "Set a monthly grocery budget."}</p></div>
            <div className="grocery-budget-heading-actions">
              <button className="button secondary small" onClick={openBudgetEditor}>{displayedBudget.configured ? "Edit budget" : "Set budget"}</button>
              <span className={`budget-status ${groceryBudgetTone === "on-track" ? "on-track" : groceryBudgetTone === "near" ? "near-limit" : "over-budget"}`}>{displayedBudgetUsage.toFixed(0)}% used</span>
            </div>
          </div>
          <div className="grocery-budget-metrics"><span><small>Allocated budget</small><strong>{money(displayedBudget.allocated, displayedBudget.currency)}</strong></span><span><small>Spent this month</small><strong>{money(displayedBudget.spent, displayedBudget.currency)}</strong></span><span><small>Remaining budget</small><strong>{money(displayedBudget.allocated - displayedBudget.spent, displayedBudget.currency)}</strong></span></div>
          <div className={`grocery-budget-progress ${groceryBudgetTone}`}><span style={{ width: `${Math.min(100, displayedBudgetUsage)}%` }} /></div>
          {displayedBudget.foreignSpending.length > 0 && <p className="grocery-budget-note">Grocery spending in other currencies is tracked separately: {displayedBudget.foreignSpending.map((item) => money(item.amount, item.currency)).join(" · ")}. No currency conversion is applied.</p>}
        </section>}
        {loading ? <section className="panel grocery-empty"><span className="spinner" />Loading your grocery carts…</section> : <>
          {currentCart ? <section className="panel current-grocery-card">
            <div className="grocery-panel-heading"><div><span className="grocery-eyebrow">Current cart</span><h2>{currentCart.name}</h2><p>{periodLabel(currentCart)}</p></div><span className={`grocery-status ${currentCart.status === "completed" ? "completed" : ""}`}>{currentCart.status === "completed" ? "Completed" : "In Progress"}</span></div>
            <div className="grocery-current-main">
              <span className="grocery-cart-icon"><ShoppingBasket size={23} /></span>
              <div><strong>{currentCart.name}</strong><small>{periodLabel(currentCart)}</small></div>
              <button className="button primary small" onClick={() => void openCurrentCart(currentCart)} disabled={saving}>{currentCart.status === "completed" ? "Reopen cart" : "Continue shopping"}</button>
            </div>
            <div className="grocery-stat-grid">
              <GroceryStat label="Cart total" value={money(currentTotals.total, currentCart.currency)} highlight />
              <GroceryStat label="Unique items" value={String(currentTotals.unique)} />
              <GroceryStat label="Total units" value={String(currentTotals.units)} />
            </div>
            <div className="grocery-progress-copy"><span>Items already added to cart</span><strong>{currentTotals.inCart} of {currentTotals.unique} items <small>{currentTotals.unique ? Math.round((currentTotals.inCart / currentTotals.unique) * 100) : 0}%</small></strong></div>
            <div className="grocery-progress"><span style={{ width: `${currentTotals.unique ? (currentTotals.inCart / currentTotals.unique) * 100 : 0}%` }} /></div>
          </section> : <section className="panel grocery-empty"><span className="grocery-empty-icon"><ShoppingBasket size={21} /></span><strong>No current grocery cart</strong><p>Create a scheduled cart to start planning your next grocery trip.</p><button className="button primary small" onClick={() => openCreate()}><Plus size={14} /> New cart</button></section>}

          <div className="grocery-overview-lower">
            <section className="panel grocery-chart-panel">
              <div className="panel-heading"><div className="section-title"><ArrowUpRight size={17} /><h2>Recent cart totals</h2></div><button className="text-button" onClick={() => { setCompareCartIds(previousCarts.filter((cart) => cart.status === "completed").slice(0, 4).map((cart) => cart.id)); setScreen("compare"); }}>Compare carts</button></div>
              <CartTrendChart carts={previousCarts.slice(0, 5)} items={items} />
            </section>
            <section className="panel recent-grocery-panel">
              <div className="panel-heading"><div className="section-title"><Clock3 size={17} /><h2>Recent carts</h2></div></div>
              {previousCarts.slice(0, 4).length ? <div className="recent-cart-list">{previousCarts.slice(0, 4).map((cart) => {
                const cartItems = items.filter((item) => item.cart_id === cart.id);
                const amount = summarizeItems(cartItems).total;
                return <button className="recent-cart-row" key={cart.id} onClick={() => { setHistoryCartId(cart.id); setScreen("history"); }}>
                  <span>{shortDate(cart.start_date)} – {shortDate(cart.end_date)}</span><strong>{money(amount, cart.currency)}</strong><small>{new Set(cartItems.map((item) => item.name.toLowerCase())).size} items</small>
                </button>;
              })}</div> : <p className="grocery-muted-copy">Previous cart totals will appear here.</p>}
              <button className="text-button grocery-view-all" onClick={() => setScreen("history")}>View all previous carts <ArrowUpRight size={13} /></button>
            </section>
          </div>
        </>}
      </>}

      {screen === "create" && <section className="grocery-form-page">
        <div className="grocery-back-row"><button className="text-button" onClick={() => setScreen("overview")}><ArrowLeft size={15} /> Groceries</button></div>
        <div className="page-heading"><div><h1>New grocery cart</h1><p>Create a scheduled cart to plan your shopping.</p></div></div>
        <form className="panel grocery-create-panel" onSubmit={(event) => void createCart(event)}>
          <label className="form-field">Cart name<input required maxLength={100} value={cartDraft.name} onChange={(event) => setCartDraft({ ...cartDraft, name: event.target.value })} placeholder="Family groceries" /></label>
          <label className="form-field">Frequency<select value={cartDraft.frequency} onChange={(event) => setCartDraft((draft) => { const frequency = event.target.value as Frequency; return { ...draft, frequency, end_date: frequency === "custom_range" ? draft.end_date : periodEnd(draft.start_date, frequency) }; })}>{frequencyOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <div className="grocery-date-fields"><span>Date range</span><label className="form-field">Start date<input type="date" required value={cartDraft.start_date} onChange={(event) => setCartDraft((draft) => ({ ...draft, start_date: event.target.value, end_date: periodEnd(event.target.value, draft.frequency) }))} /></label><label className="form-field">End date<input type="date" required min={cartDraft.start_date} value={cartDraft.end_date} onChange={(event) => setCartDraft({ ...cartDraft, end_date: event.target.value })} /></label></div>
          <label className="form-field">Currency<select value={cartDraft.currency} onChange={(event) => setCartDraft({ ...cartDraft, currency: event.target.value })}><option value="PHP">PHP – Philippine peso (PHP)</option></select></label>
          <div className="grocery-info-notice"><CircleHelp size={17} /><span>Frequency defines this cart’s date range.<br />Review dates before creating.</span></div>
          <fieldset className="grocery-start-options"><legend>Start with</legend>
            <label className={`grocery-radio-card ${cartDraft.startWith === "empty" ? "selected" : ""}`}><input type="radio" name="startWith" checked={cartDraft.startWith === "empty"} onChange={() => setCartDraft({ ...cartDraft, startWith: "empty" })} /><span><strong>Start empty</strong><small>Create a new cart with no items.</small></span></label>
            <label className={`grocery-radio-card ${cartDraft.startWith === "reuse" ? "selected" : ""}`}><input type="radio" name="startWith" checked={cartDraft.startWith === "reuse"} disabled={!carts.length} onChange={() => setCartDraft({ ...cartDraft, startWith: "reuse" })} /><span><strong>Reuse a previous cart</strong><small>Copy items from a past cart.</small></span></label>
          </fieldset>
          {cartDraft.startWith === "reuse" && carts.length > 0 && <label className="form-field">Previous cart<select value={cartForReuse || previousCarts[0]?.id || carts[0].id} onChange={(event) => setCartForReuse(event.target.value)}>{sortCarts(carts).map((cart) => <option key={cart.id} value={cart.id}>{dateLabel(cart.start_date)} – {dateLabel(cart.end_date)} · {cart.name}</option>)}</select></label>}
          {cartDraft.startWith === "reuse" && carts.length > 0 && (() => {
            const sourceId = cartForReuse || previousCarts[0]?.id || carts[0].id;
            const sourceItems = items.filter((item) => item.cart_id === sourceId);
            if (!sourceItems.length) return null;
            const estimate = estimateAtLastPrices(sourceItems, allPriceMemory);
            const impact = budgetStatus?.configured ? groceryPurchasePreview(budgetStatus.allocated, budgetStatus.spent, estimate) : null;
            return <p className={`grocery-cart-estimate ${impact && impact.overBy > 0 ? "over" : ""}`} role="status">
              Estimated total ≈ <strong>{money(estimate, cartDraft.currency)}</strong> at the latest prices for {sourceItems.length} {sourceItems.length === 1 ? "item" : "items"}.
              {impact && (impact.overBy > 0
                ? <> That&apos;s {money(impact.overBy, cartDraft.currency)} over your grocery budget.</>
                : <> {money(impact.remaining, cartDraft.currency)} of your grocery budget would be left.</>)}
            </p>;
          })()}
          <div className="grocery-form-actions"><button type="button" className="button secondary" onClick={() => setScreen("overview")}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Creating…" : "Create cart"}</button></div>
        </form>
      </section>}

      {screen === "manage" && activeCart && <div className="grocery-manage-page">
        <div className="grocery-back-row"><button className="text-button" onClick={() => setScreen("overview")}><ArrowLeft size={15} /> Groceries</button></div>
        <div className="page-heading grocery-manage-heading">
          <div><h1>{activeCart.name}</h1><p>{periodLabel(activeCart)} <select
            aria-label="Cart status"
            className={`grocery-status ${activeCart.status === "completed" ? "completed" : ""}`}
            value={activeCart.status}
            disabled={saving}
            onChange={(event) => void setCartStatus(event.target.value as Cart["status"])}
          ><option value="in_progress">In Progress</option><option value="completed">Completed</option></select></p></div>
          <div className="grocery-budget-heading-actions">
            <button className="button secondary small" onClick={beginEditCart}><PencilLine size={14} /> Edit cart details</button>
          </div>
        </div>
        <div className="grocery-toolbar"><label className="search-field"><Search size={16} /><input value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} placeholder="Search items" aria-label="Search items" /></label><div><button className="button secondary small" onClick={() => openReuse()}><Copy size={14} /> Reuse previous items</button><button className="button secondary small" onClick={() => { setShowImportDialog(true); setError(""); setImportError(""); }}><Upload size={14} /> Import items</button><button className="button primary small" onClick={beginAddItem}><Plus size={14} /> Add item</button><GroceryShareControl cartId={activeCart.id} cartName={activeCart.name} disabled={previewMode || activeCart.status !== "in_progress"} onCoauthorsChange={setShareCoauthors} /></div></div>
        {showCartEditor && <form className="panel grocery-create-panel" onSubmit={(event) => void saveCartDetails(event)}>
          <div className="panel-heading"><div><div className="section-title"><PencilLine size={17} /><h2>Edit cart details</h2></div><p>Update the name, schedule, date range, and currency.</p></div></div>
          <label className="form-field">Cart name<input required maxLength={100} value={cartDraft.name} onChange={(event) => setCartDraft({ ...cartDraft, name: event.target.value })} /></label>
          <label className="form-field">Frequency<select value={cartDraft.frequency} onChange={(event) => setCartDraft((draft) => { const frequency = event.target.value as Frequency; return { ...draft, frequency, end_date: frequency === "custom_range" ? draft.end_date : periodEnd(draft.start_date, frequency) }; })}>{frequencyOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <div className="grocery-date-fields"><span>Date range</span><label className="form-field">Start date<input type="date" required value={cartDraft.start_date} onChange={(event) => setCartDraft((draft) => ({ ...draft, start_date: event.target.value, end_date: draft.frequency === "custom_range" ? draft.end_date : periodEnd(event.target.value, draft.frequency) }))} /></label><label className="form-field">End date<input type="date" required min={cartDraft.start_date} value={cartDraft.end_date} onChange={(event) => setCartDraft({ ...cartDraft, end_date: event.target.value })} /></label></div>
          <label className="form-field">Currency code<input required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" value={cartDraft.currency} onChange={(event) => setCartDraft({ ...cartDraft, currency: event.target.value.toUpperCase() })} /></label>
          <div className="grocery-form-actions"><button type="button" className="button secondary" onClick={() => setShowCartEditor(false)} disabled={saving}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save cart details"}</button></div>
        </form>}
        <div className="grocery-bulk-toolbar">
          <div className="grocery-selection-summary">
            <label className="grocery-master-select"><input ref={masterItemCheckbox} type="checkbox" aria-label="Select all grocery items" checked={allActiveItemsSelected} onChange={(event) => setSelectedItemIds(event.target.checked ? activeItems.map((item) => item.id) : [])} /><span>All items</span></label>
            <span aria-live="polite">{selectedActiveItemIds.length} of {activeItems.length} items selected</span>
          </div>
          <div className="grocery-bulk-actions">
            <button className="button secondary small" onClick={() => setSelectedItemIds(activeItems.map((item) => item.id))} disabled={!activeItems.length}>Select all</button>
            <button className="button secondary small" onClick={() => setSelectedItemIds([])} disabled={!selectedActiveItemIds.length}>Unselect all</button>
            <button className="button danger-button small" onClick={() => setBulkDeleteMode("selected")} disabled={!selectedActiveItemIds.length}>Delete selected</button>
            <button className="button danger-button small" onClick={() => setBulkDeleteMode("all")} disabled={!activeItems.length}>Delete all items</button>
          </div>
        </div>
        <section className="panel grocery-items-panel">
          {filteredActiveItems.length ? <div className="grocery-table-wrap"><table className="grocery-table"><thead><tr><th aria-label="Selection"></th><th>Item</th><th>Category</th><th>Qty</th><th>Unit price</th><th>Subtotal</th><th>In cart</th><th>Actions</th></tr></thead><tbody>
            {filteredActiveItems.map((item) => {
              const unitPrice = Number(item.unit_price);
              const subtotal = Number(item.quantity) * unitPrice;
              const priceUnit = item.unit.trim().toLowerCase() === "kg" ? ` / ${item.unit}` : " each";
              const category = groceryItemCategory(item.name);
              const editor = shareCoauthors.find((coauthor) =>
                coauthor.active_item_id === item.id &&
                coauthor.status === "EDITING",
              );
              return <tr key={item.id} className={item.in_cart ? "purchased-row" : ""}>
                <td data-label="Select"><input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedActiveItemIds.includes(item.id)} onChange={(event) => setSelectedItemIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} /></td>
                <td data-label="Item">
                  <strong title={item.name}>{item.name}</strong>
                  {editor && <span className="grocery-row-presence">{editor.display_name} is editing…</span>}
                  <span className="grocery-item-mobile-details">
                    <span>{item.quantity} {item.unit}</span>
                    <span aria-hidden="true">•</span>
                    <span>{money(unitPrice, activeCart.currency)}{priceUnit}</span>
                  </span>
                </td>
                <td data-label="Category"><span className={`grocery-category-pill ${category.toLocaleLowerCase().replaceAll(/[^a-z]/g, "-")}`}>{category}</span></td>
                <td data-label="Qty">{item.quantity} {item.unit}</td>
                <td data-label="Unit price">{money(unitPrice, activeCart.currency)}</td>
                <td data-label="Subtotal"><strong>{money(subtotal, activeCart.currency)}</strong></td>
                <td data-label="In cart"><button
                  type="button"
                  role="switch"
                  aria-checked={item.in_cart}
                  className={`grocery-cart-toggle ${item.in_cart ? "checked" : ""}`}
                  aria-label={`Mark ${item.name} ${item.in_cart ? "pending" : "in cart"}`}
                  onClick={() => void toggleInCart(item)}
                >{item.in_cart ? <Check size={13} /> : <ShoppingCart size={13} />}{item.in_cart ? "In Cart" : "Pending"}</button></td>
                <td data-label="Actions">
                  <button className="icon-button" aria-label={`Edit ${item.name}`} onClick={() => beginEditItem(item)}><PencilLine size={14} /></button>
                  <button className="icon-button danger-icon" aria-label={`Delete ${item.name}`} onClick={() => setDeleteItem(item)}>
                    <span className="grocery-delete-label">Delete</span>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>;
            })}
          </tbody></table></div> : <div className="grocery-items-empty"><span className="grocery-empty-icon"><ShoppingBasket size={20} /></span><strong>{itemSearch ? "No matching items" : "No grocery items found"}</strong><p>{itemSearch ? "Try another search." : "Start adding items to your grocery cart."}</p>{!itemSearch && <button className="button primary small" onClick={beginAddItem}><Plus size={14} /> Add item</button>}</div>}
          <div className="grocery-summary-footer"><span><small>Unique items</small><strong>{totals.unique}</strong></span><span><small>Total units</small><strong>{totals.units}</strong></span><span><small>In cart</small><strong>{totals.inCart}</strong></span><span><small>Pending</small><strong>{Math.max(0, totals.unique - totals.inCart)}</strong></span><span><small>Cart total</small><strong>{money(totals.total, activeCart.currency)}</strong></span></div>
        </section>
        {displayedBudget?.configured && activeCart.currency !== displayedBudget.currency && <p className="currency-note">This cart uses {activeCart.currency}; it will be reported separately and will not be converted into the {displayedBudget.currency} Grocery Budget.</p>}
        <div className="grocery-manage-actions"><span className="grocery-mobile-cart-total"><small>Cart total • {totals.unique} items</small><strong>{money(totals.total, activeCart.currency)}</strong></span><button className="button secondary" onClick={() => void saveChanges()} disabled={saving}>{saving ? "Refreshing…" : "Refresh cart"}</button>{activeCart.status === "in_progress" && <button className="button primary" onClick={() => void completeCart()} disabled={saving}>{saving ? "Saving…" : "Complete cart"}</button>}</div>
      </div>}

      {screen === "reuse" && <>
        <div className="grocery-back-row"><button className="text-button" onClick={() => setScreen("manage")}><ArrowLeft size={15} /> {activeCart?.name ?? "Current cart"}</button></div>
        <div className="page-heading"><div><h1>Add from a previous cart</h1><p>Select items to add to your current grocery cart.</p></div></div>
        <section className="panel grocery-reuse-panel">
          <label className="form-field">Source cart<select value={sourceCartId} onChange={(event) => { setSourceCartId(event.target.value); setSelectedSourceItems([]); }}><option value="">Select a previous cart</option>{sortCarts(carts.filter((cart) => cart.id !== activeCart?.id)).map((cart) => <option value={cart.id} key={cart.id}>{dateLabel(cart.start_date)} – {dateLabel(cart.end_date)} · {cart.name}</option>)}</select></label>
          <label className="search-field grocery-reuse-search"><Search size={16} /><input value={reuseSearch} onChange={(event) => setReuseSearch(event.target.value)} placeholder="Search items in this cart" aria-label="Search items in source cart" /></label>
          {sourceItems.length ? <>
            <label className="grocery-select-all"><input type="checkbox" checked={sourceItems.length > 0 && sourceItems.every((item) => selectedSourceItems.includes(item.id))} onChange={(event) => setSelectedSourceItems(event.target.checked ? sourceItems.map((item) => item.id) : [])} /> Select all ({sourceItems.length})</label>
            <div className="grocery-table-wrap"><table className="grocery-table reuse-table"><thead><tr><th>Select item</th><th>Name</th><th>Previous price</th><th>Quantity</th></tr></thead><tbody>{sourceItems.map((item) => {
              const isSelected = selectedSourceItems.includes(item.id);
              const matched = activeItems.some((active) => active.name.toLowerCase() === item.name.toLowerCase() && active.unit.toLowerCase() === item.unit.toLowerCase());
              return <tr key={item.id}><td data-label="Select item"><input type="checkbox" checked={isSelected} onChange={() => toggleSourceItem(item.id)} /></td><td data-label="Name"><strong>{item.name}</strong>{matched && <small className="grocery-merge-note">Will merge quantity</small>}</td><td data-label="Previous price">{money(Number(item.unit_price), sourceCart?.currency)}</td><td data-label="Quantity"><input className="grocery-quantity-input" aria-label={`Quantity of ${item.name} to copy`} type="number" min="0.001" step="0.001" value={sourceQuantities[item.id] ?? String(item.quantity)} onChange={(event) => setSourceQuantities({ ...sourceQuantities, [item.id]: event.target.value })} /></td></tr>;
            })}</tbody></table></div>
            <p className="grocery-reference-note"><CircleHelp size={15} /> Previous prices are reference values. Current item prices remain editable after import; matching names and units keep their current price and merge quantities.</p>
            <div className="grocery-reuse-footer"><span>{selectedSourceItems.length} items selected</span><div><button className="button secondary" onClick={() => void copySelectedItems(true)} disabled={saving}>{saving ? "Copying…" : "Copy entire list"}</button><button className="button primary" onClick={() => void copySelectedItems()} disabled={!selectedSourceItems.length || saving}>{saving ? "Copying…" : "Add selected items"}</button></div></div>
          </> : <div className="grocery-items-empty">{sourceCart ? "No items match this search in the selected cart." : "Choose a previous cart with grocery items to reuse."}</div>}
        </section>
      </>}

      {screen === "history" && <div className="grocery-history-page">
        <div className="page-heading"><div><h1>Cart history</h1><p>Your past grocery carts.</p></div><button className="button secondary small" onClick={() => { setCompareCartIds(carts.filter((cart) => cart.status === "completed").slice(0, 4).map((cart) => cart.id)); setScreen("compare"); }}>Compare carts</button></div>
        <div className="grocery-history-filters"><label className="search-field"><Search size={16} /><input value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search cart name" aria-label="Search cart name" /></label><label className="form-field">Frequency<select value={historyFrequency} onChange={(event) => setHistoryFrequency(event.target.value)}><option value="all">All frequencies</option>{frequencyOptions.filter((option) => option.value !== "daily" && option.value !== "custom_range").map((option) => <option key={option.value} value={option.value}>{option.value === "twice_monthly" ? "Twice Monthly" : option.label.split(" (")[0]}</option>)}</select></label><label className="form-field">From<input type="date" value={historyFrom} onChange={(event) => setHistoryFrom(event.target.value)} /></label><label className="form-field">To<input type="date" value={historyTo} onChange={(event) => setHistoryTo(event.target.value)} /></label></div>
        <div className="grocery-history-layout">
          <section className="panel grocery-history-list"><div className="panel-heading"><div className="section-title"><CalendarDays size={17} /><h2>Previous carts</h2></div><span className="subtle-label">{historyCarts.length} carts</span></div>
            {historyCarts.length ? <div className="grocery-history-table-wrap"><table className="grocery-history-table"><thead><tr><th>Name</th><th>Date range</th><th>Frequency</th><th>Items</th><th>Total</th><th>Actions</th></tr></thead><tbody>{historyCarts.map((cart) => {
              const rows = items.filter((item) => item.cart_id === cart.id);
              const cartTotal = summarizeItems(rows).total;
              return <tr key={cart.id} className={historyCartId === cart.id ? "selected" : ""} onClick={() => setHistoryCartId(cart.id)}><td data-label="Name"><strong>{cart.name}</strong></td><td data-label="Date range">{shortDate(cart.start_date)} – {shortDate(cart.end_date)}</td><td data-label="Frequency">{frequencyOptions.find((option) => option.value === cart.frequency)?.label.split(" (")[0]}</td><td data-label="Items">{new Set(rows.map((item) => item.name.toLowerCase())).size}</td><td data-label="Total"><strong>{money(cartTotal, cart.currency)}</strong></td><td data-label="Actions"><button className="button secondary small" onClick={(event) => { event.stopPropagation(); setHistoryCartId(cart.id); }}>View</button><button className="button secondary small" onClick={(event) => { event.stopPropagation(); openHistoryReuse(cart); }}>Reuse</button></td></tr>;
            })}</tbody></table></div> : <div className="grocery-empty-small">{loading ? "Loading carts…" : "No grocery carts match these filters."}</div>}
          </section>
          {selectedHistoryCart && <section className="panel grocery-history-detail">
            <div className="panel-heading"><div><div className="section-title"><ShoppingBasket size={17} /><h2>Cart details</h2></div></div><span className={`grocery-status ${selectedHistoryCart.status === "completed" ? "completed" : ""}`}>{selectedHistoryCart.status === "completed" ? "Completed" : "In Progress"}</span></div><strong>{selectedHistoryCart.name}</strong><p>{periodLabel(selectedHistoryCart)}</p>
            {historyItems.length ? <div className="history-item-list">{historyItems.map((item) => <div key={item.id}><span>{item.name}<small>{item.quantity} {item.unit}</small></span><span>{money(Number(item.unit_price), selectedHistoryCart.currency)}<small>{money(Number(item.quantity) * Number(item.unit_price), selectedHistoryCart.currency)}</small></span></div>)}</div> : <p className="grocery-muted-copy">No items were saved in this cart.</p>}
            <div className="history-total"><span>Cart total</span><strong>{money(summarizeItems(historyItems).total, selectedHistoryCart.currency)}</strong></div>
            <div className="grocery-history-actions"><button className="button secondary small" disabled={saving} onClick={() => void openCurrentCart(selectedHistoryCart)}>{selectedHistoryCart.status === "completed" ? "Reopen cart" : "Edit cart"}</button><button className="button secondary small" onClick={() => openHistoryReuse(selectedHistoryCart)}>Reuse items</button><button className="button danger-button small" onClick={() => setDeleteCart(selectedHistoryCart)}>Delete cart</button></div>
          </section>}
        </div>
      </div>}

      {screen === "compare" && <div className="grocery-compare-page">
        <div className="page-heading"><div><h1>Cart comparison</h1><p>Compare total costs, item counts, and prices across carts.</p></div><button className="button secondary small" onClick={() => setScreen("history")}><ArrowLeft size={14} /> Cart history</button></div>
        <section className="panel grocery-compare-filters">
          <fieldset className="compare-cart-select"><legend>Select carts</legend>{sortCarts(carts.filter((cart) => cart.status === "completed")).map((cart) => <label className={compareCartIds.includes(cart.id) ? "selected" : ""} key={cart.id}><input type="checkbox" checked={compareCartIds.includes(cart.id)} onChange={(event) => setCompareCartIds((ids) => event.target.checked ? [...ids, cart.id] : ids.filter((id) => id !== cart.id))} />{shortDate(cart.start_date)}–{shortDate(cart.end_date)}</label>)}</fieldset>
          <label className="form-field">Currency<select value={selectedCompareCurrency} onChange={(event) => setCompareCurrency(event.target.value)}>{compareCurrencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
          <label className="form-field">Frequency<select value={compareFrequency} onChange={(event) => setCompareFrequency(event.target.value)}><option value="all">All frequencies</option>{frequencyOptions.map((option) => <option key={option.value} value={option.value}>{option.label.split(" (")[0]}</option>)}</select></label>
          <div className="grocery-compare-tabs" role="tablist" aria-label="Comparison view"><button role="tab" aria-selected={compareView === "cart"} className={compareView === "cart" ? "active" : ""} onClick={() => setCompareView("cart")}>By cart</button><button role="tab" aria-selected={compareView === "monthly"} className={compareView === "monthly" ? "active" : ""} onClick={() => setCompareView("monthly")}>Monthly</button></div>
        </section>
        {compareCarts.length ? <>
          {compareView === "cart" ? <div className="grocery-compare-grid"><ComparisonBars label="Cart total (PHP)" values={compareCarts.map((cart) => { const total = summarizeItems(items.filter((item) => item.cart_id === cart.id)).total; return { label: `${shortDate(cart.start_date)}–${shortDate(cart.end_date)}`, value: total, formatted: money(total, cart.currency) }; })} /><ComparisonBars label="Unique item count" values={compareCarts.map((cart) => ({ label: `${shortDate(cart.start_date)}–${shortDate(cart.end_date)}`, value: new Set(items.filter((item) => item.cart_id === cart.id).map((item) => item.name.toLowerCase())).size, formatted: String(new Set(items.filter((item) => item.cart_id === cart.id).map((item) => item.name.toLowerCase())).size) }))} /></div> : <MonthlyComparison carts={compareCarts} items={items} />}
          <div className="grocery-price-comparison"><section className="panel">
            <div className="panel-heading"><div className="section-title"><ArrowUpRight size={17} /><h2>Selected item price</h2></div><label className="form-field">Item<select value={compareItemName} onChange={(event) => setCompareItemName(event.target.value)}><option value="">Select an item</option>{selectableCompareItems.map((name) => <option key={name}>{name}</option>)}</select></label></div>
            {compareItemPoints.length ? <div className="grocery-item-price-chart">{compareItemPoints.map(({ cart, item }, index) => <div key={cart.id}><span>{shortDate(cart.start_date)}</span><i style={{ left: `${compareItemPoints.length === 1 ? 50 : index / (compareItemPoints.length - 1) * 100}%` }} /><strong>{money(Number(item?.unit_price), cart.currency)}</strong></div>)}</div> : <p className="grocery-empty-small">Historical saved prices for the selected item will appear here.</p>}
          </section>
          <section className="panel grocery-price-summary"><div className="panel-heading"><h2>Latest vs previous</h2></div><div><span>Latest price<strong>{latestPrice === undefined ? "—" : money(Number(latestPrice), selectedCompareCurrency)}</strong></span><span>Previous price<strong>{previousPrice === undefined ? "—" : money(Number(previousPrice), selectedCompareCurrency)}</strong></span><span>Difference<strong>{latestPrice === undefined || previousPrice === undefined ? "—" : `${Number(latestPrice) - Number(previousPrice) >= 0 ? "+" : "−"}${money(Math.abs(Number(latestPrice) - Number(previousPrice)), selectedCompareCurrency)}`}</strong></span></div></section></div>
          <p className="grocery-compare-note"><CircleHelp size={15} /> Cart totals reflect the saved quantities × unit prices; editing a completed cart updates its historical total. Different frequencies may cover different numbers of days.</p>
        </> : <section className="panel grocery-empty"><span className="grocery-empty-icon"><ArrowUpRight size={20} /></span><strong>Select completed carts to compare</strong><p>Choose two or more historical carts above to view grocery totals and saved item prices.</p></section>}
      </div>}

      {editingItem && <div className="modal-backdrop grocery-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingItem(null); }}><section className="modal-card grocery-item-drawer" role="dialog" aria-modal="true" aria-labelledby="grocery-item-title">
        <SheetHeader titleId="grocery-item-title" title="Edit grocery item" description="Update item details and price." onCancel={() => setEditingItem(null)} done={{ label: saving ? "Saving…" : "Save", form: "grocery-item-form", disabled: saving }} />
        <ItemEditor itemDraft={itemDraft} setItemDraft={setItemDraft} saving={saving} onSave={saveItem} currency={activeCart?.currency ?? "PHP"} memory={priceMemory} />
      </section></div>}
      {screen === "manage" && !editingItem && <AddItemDrawer
        itemDraft={itemDraft}
        setItemDraft={setItemDraft}
        saving={saving}
        onSave={saveItem}
        currency={activeCart?.currency ?? "PHP"}
        memory={priceMemory}
        visible={showAddItem}
        onClose={() => { setShowAddItem(false); setItemDraft(emptyItemDraft); }}
      />}
      {showImportDialog && <div className="modal-backdrop grocery-import-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeImportDialog(); }}><section className="modal-card grocery-import-modal" role="dialog" aria-modal="true" aria-labelledby="grocery-import-title">
        <div className="modal-heading"><div><h2 id="grocery-import-title">Import grocery items</h2><p>Preview and review each row before adding it to {activeCart?.name ?? "your cart"}.</p></div><button className="icon-button" onClick={closeImportDialog} aria-label="Close" disabled={importLoading || saving}><X size={18} /></button></div>
        {importError && <p className="grocery-import-error" role="alert">{importError}</p>}
        {!importFileName && <div className={`grocery-import-dropzone ${importDragging ? "dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setImportDragging(true); }} onDragLeave={() => setImportDragging(false)} onDrop={(event) => { event.preventDefault(); setImportDragging(false); const file = event.dataTransfer.files[0]; if (file) void processImportFile(file); }}>
          <span className="grocery-import-icon"><FileSpreadsheet size={22} /></span><strong>{importLoading ? "Reading your file…" : "Drop a CSV or Excel file here"}</strong><p>CSV or .xlsx · up to 10 MB. Files are read in this browser.</p><input ref={importFileInput} className="visually-hidden" type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { const file = event.target.files?.[0]; if (file) void processImportFile(file); }} /><button className="button secondary small" type="button" disabled={importLoading} onClick={() => importFileInput.current?.click()}>{importLoading ? "Reading…" : "Choose file"}</button>
        </div>}
        {importLoading && <div className="grocery-import-loading"><span className="spinner" />Parsing file locally…</div>}
        {importFileName && !importLoading && <>
          <div className="grocery-import-file"><span><FileSpreadsheet size={16} />{importFileName}</span><button className="text-button" onClick={() => { setImportFileName(""); setImportRows([]); setImportError(""); }}>Choose another file</button></div>
          <div className="grocery-import-summary"><span><small>Rows found</small><strong>{importRows.length}</strong></span><span><small>Valid rows</small><strong>{validImportRows.length}</strong></span><span><small>Rows with warnings</small><strong className={warningRowCount ? "warning-count" : ""}>{warningRowCount}</strong></span></div>
          <div className="grocery-import-table-wrap"><table className="grocery-import-table"><thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Subtotal</th><th>Review</th></tr></thead><tbody>{importRows.map((row) => <tr key={row.id} className={row.warnings.length ? "invalid-import-row" : ""}>
            <td data-label="Item"><strong>{row.name || "—"}</strong></td><td data-label="Qty">{row.quantity ?? "—"} {row.unit}</td><td data-label="Price">{row.unit_price === null ? "—" : money(row.unit_price, activeCart?.currency)}</td><td data-label="Subtotal">{row.quantity === null || row.unit_price === null ? "—" : money(row.quantity * row.unit_price, activeCart?.currency)}</td><td data-label="Review">
              {row.warnings.length ? <ul className="grocery-row-warnings">{row.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : row.duplicateItemId ? <fieldset className="grocery-duplicate-options"><legend>Duplicate item detected.</legend>
                <label><input type="radio" name={`duplicate-${row.id}`} checked={row.duplicateStrategy === "update"} onChange={() => setImportStrategy(row.id, "update")} /><span><strong>Update Existing Item</strong><small>Replace quantity and price.</small></span></label>
                <label><input type="radio" name={`duplicate-${row.id}`} checked={row.duplicateStrategy === "merge"} onChange={() => setImportStrategy(row.id, "merge")} /><span><strong>Merge Quantities</strong><small>Add quantity; keep current price.</small></span></label>
                <label><input type="radio" name={`duplicate-${row.id}`} checked={row.duplicateStrategy === "skip"} onChange={() => setImportStrategy(row.id, "skip")} /><span><strong>Skip Duplicate</strong><small>Keep current item unchanged.</small></span></label>
              </fieldset> : <span className="grocery-import-ready"><Check size={13} /> Ready</span>}
            </td></tr>)}</tbody></table></div>
          {warningRowCount > 0 && <p className="grocery-import-warning"><CircleHelp size={15} /> Rows with warnings will be skipped. Correct the file and upload it again to import them.</p>}
          <div className="grocery-import-actions"><button className="button secondary" onClick={closeImportDialog} disabled={saving}>Cancel</button><button className="button primary" onClick={() => void importGroceryItems()} disabled={!actionableImportCount || saving}>{saving ? "Importing…" : "Import Items"}</button></div>
        </>}
      </section></div>}
      {showBudgetWarning && displayedBudget && groceryPurchaseImpact && activeCart && <div className="modal-backdrop" role="presentation"><section className="modal-card grocery-budget-warning" role="alertdialog" aria-modal="true" aria-labelledby="grocery-budget-warning-title">
        <SheetHeader titleId="grocery-budget-warning-title" title="This purchase exceeds your Grocery Budget" description={<>The cart is {money(groceryPurchaseImpact.overBy, displayedBudget.currency)} over the remaining budget.</>} onCancel={() => setShowBudgetWarning(false)} done={{ label: saving ? "Saving…" : "Proceed", onClick: () => void completeCart(true), disabled: saving }} />
        <div className="grocery-budget-impact"><span>Current Grocery Spend<strong>{money(groceryPurchaseImpact.current, displayedBudget.currency)} / {money(displayedBudget.allocated, displayedBudget.currency)}</strong></span><span>After Purchase Spend<strong>{money(groceryPurchaseImpact.after, displayedBudget.currency)} / {money(displayedBudget.allocated, displayedBudget.currency)}</strong></span><span>Remaining Budget<strong className={groceryPurchaseImpact.remaining < 0 ? "budget-over-limit" : ""}>{money(groceryPurchaseImpact.remaining, displayedBudget.currency)}</strong></span><span>Budget Utilization<strong>{groceryPurchaseImpact.utilization.toFixed(0)}%</strong></span></div>
        <div className="modal-actions sheet-desktop-only"><button className="button secondary" onClick={() => setShowBudgetWarning(false)}>Cancel</button><button className="button primary" disabled={saving} onClick={() => void completeCart(true)}>{saving ? "Saving…" : "Proceed Anyway"}</button></div>
      </section></div>}
      {showBudgetEditor && displayedBudget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowBudgetEditor(false); }}><form id="grocery-budget-form" className="modal-card grocery-budget-editor" role="dialog" aria-modal="true" aria-labelledby="grocery-budget-editor-title" onSubmit={(event) => void saveBudget(event)}>
        <SheetHeader titleId="grocery-budget-editor-title" title={displayedBudget.configured ? "Edit Grocery Budget" : "Set Grocery Budget"} description="Update this month’s grocery allocation without leaving this page." onCancel={() => setShowBudgetEditor(false)} cancelDisabled={saving} done={{ label: saving ? "Saving…" : "Save", form: "grocery-budget-form", disabled: saving }} />
        <label className="form-field">Monthly allocated budget ({displayedBudget.currency})<input autoFocus required type="number" min="0" step="0.01" value={budgetDraft} onChange={(event) => setBudgetDraft(event.target.value)} /></label>
        <p className="grocery-budget-edit-spent">Spent this month: {money(displayedBudget.spent, displayedBudget.currency)}</p>
        <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" onClick={() => setShowBudgetEditor(false)} disabled={saving}>Cancel</button><button className="button primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save budget"}</button></div>
      </form></div>}
      {deleteItem && <ConfirmDialog title="Remove item?" text={`Are you sure you want to remove "${deleteItem.name}" from your cart?`} cancel={() => setDeleteItem(null)} confirm={() => void confirmDeleteItem()} saving={saving} />}
      {bulkDeleteMode && activeCart && <ConfirmDialog
        title={bulkDeleteMode === "selected" ? "Delete Selected Items" : "Delete All Items"}
        text={bulkDeleteMode === "selected"
          ? `You are about to permanently remove ${selectedActiveItemIds.length} grocery ${selectedActiveItemIds.length === 1 ? "item" : "items"}.`
          : "You are about to remove ALL grocery items from this cart."}
        details={bulkDeleteMode === "all" ? [
          { label: "Items to remove", value: String(activeItems.length) },
          { label: "Current Cart Total", value: money(totals.total, activeCart.currency) },
        ] : undefined}
        warning={bulkDeleteMode === "all" ? "This action cannot be undone." : undefined}
        confirmLabel={bulkDeleteMode === "selected" ? "Delete Selected" : "Delete All Items"}
        savingLabel="Deleting…"
        cancel={() => setBulkDeleteMode(null)}
        confirm={() => void confirmBulkDelete()}
        saving={saving}
        danger
      />}
      {deleteCart && <ConfirmDialog title="Delete this cart and its items?" text="This action cannot be undone." cancel={() => setDeleteCart(null)} confirm={() => void removeCart()} saving={saving} danger />}
    </div>
  );
}

function GroceryStat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return <div className={`grocery-stat ${highlight ? "highlight" : ""}`}><span>{label}</span><strong>{value}</strong></div>;
}

function CartTrendChart({ carts, items }: { carts: Cart[]; items: Item[] }) {
  if (!carts.length) return <p className="grocery-muted-copy chart-no-data">Previous cart totals will appear here.</p>;
  const points = [...carts].reverse().map((cart, index, list) => {
    const cartItems = items.filter((item) => item.cart_id === cart.id);
    return {
      cart,
      total: summarizeItems(cartItems).total,
      x: list.length === 1 ? 50 : 8 + (index / (list.length - 1)) * 84,
    };
  });
  const maximum = Math.max(...points.map((point) => point.total), 1);
  const coords = points.map(({ total, x }) => `${x},${57 - (total / maximum) * 44}`).join(" ");
  return <div className="grocery-trend"><div className="grocery-trend-axis"><span>{money(maximum)}</span><span>{money(maximum / 2)}</span><span>₱0</span></div><svg viewBox="0 0 100 64" role="img" aria-label="Recent grocery cart totals"><polyline points={coords} fill="none" stroke="#1f8a66" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />{points.map(({ cart, total, x }) => <circle key={cart.id} cx={x} cy={57 - (total / maximum) * 44} r="2" fill="#1f8a66"><title>{dateLabel(cart.start_date)} – {dateLabel(cart.end_date)}: {money(total, cart.currency)}</title></circle>)}</svg><div className="grocery-trend-labels">{points.map(({ cart }) => <span key={cart.id}>{shortDate(cart.start_date)}–{shortDate(cart.end_date)}</span>)}</div></div>;
}

function ItemEditor({
  itemDraft,
  setItemDraft,
  saving,
  onSave,
  currency,
  memory,
}: {
  itemDraft: ItemDraft;
  setItemDraft: (draft: ItemDraft) => void;
  saving: boolean;
  onSave: (event: React.FormEvent<HTMLFormElement>) => void;
  currency: string;
  /** Latest prices from earlier carts, for suggestions and the price hint. */
  memory?: ReadonlyMap<string, PriceMemory>;
}) {
  const subtotal = Number(itemDraft.quantity || 0) * Number(itemDraft.unit_price || 0);
  const remembered = memory?.get(priceKey(itemDraft.name));
  const typedPrice = Number(itemDraft.unit_price);
  const change = remembered && itemDraft.unit_price !== "" && Number.isFinite(typedPrice) ? priceChange(typedPrice, remembered.unitPrice) : null;
  const suggestions = memory ? suggestedItemNames(memory) : [];
  return <form id="grocery-item-form" className="form-stack grocery-item-form" onSubmit={onSave}>
    <label className="form-field">Item name<input required maxLength={100} list={suggestions.length ? "grocery-item-names" : undefined} autoComplete="off" value={itemDraft.name} onChange={(event) => {
      const name = event.target.value;
      const match = memory?.get(priceKey(name));
      // Picking a remembered item fills in its unit and last price; a typed price is kept.
      setItemDraft(match && itemDraft.unit_price === ""
        ? { ...itemDraft, name, unit: units.includes(match.unit) ? match.unit : itemDraft.unit, unit_price: String(match.unitPrice) }
        : { ...itemDraft, name });
    }} placeholder="e.g. Bananas" /></label>
    {suggestions.length > 0 && <datalist id="grocery-item-names">{suggestions.map((name) => <option key={name} value={name} />)}</datalist>}
    <div className="form-grid"><label className="form-field">Quantity<input required type="number" min="0.001" step="0.001" value={itemDraft.quantity} onChange={(event) => setItemDraft({ ...itemDraft, quantity: event.target.value })} /></label><label className="form-field">Unit<select value={itemDraft.unit} onChange={(event) => setItemDraft({ ...itemDraft, unit: event.target.value })}>{units.map((unit) => <option key={unit}>{unit}</option>)}</select></label></div>
    <label className="form-field">Unit price ({currency})<input required type="number" min="0" step="0.01" value={itemDraft.unit_price} onChange={(event) => setItemDraft({ ...itemDraft, unit_price: event.target.value })} placeholder="0.00" aria-describedby={remembered ? "grocery-price-memory" : undefined} /></label>
    {remembered && <p id="grocery-price-memory" className={`grocery-price-memory ${change?.direction ?? "same"}`}>
      Last time {money(remembered.unitPrice, currency)} / {remembered.unit} ({dateLabel(remembered.date)})
      {change && change.direction !== "same" && <strong> · {change.direction === "up" ? "↑" : "↓"} {money(Math.abs(change.change), currency)} vs last time</strong>}
      {(!change || change.direction === "same") && remembered.previousPrice !== null && remembered.previousPrice !== remembered.unitPrice && <span> · was {money(remembered.previousPrice, currency)} before</span>}
    </p>}
    <label className="form-field">Subtotal<input readOnly value={money(subtotal, currency)} /></label>
    <div className="modal-actions sheet-desktop-only"><button className="button primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save item"}</button></div>
  </form>;
}

function AddItemDrawer({
  itemDraft,
  setItemDraft,
  saving,
  onSave,
  currency,
  visible,
  onClose,
  memory,
}: {
  itemDraft: ItemDraft;
  setItemDraft: (draft: ItemDraft) => void;
  saving: boolean;
  onSave: (event: React.FormEvent<HTMLFormElement>) => void;
  currency: string;
  memory?: ReadonlyMap<string, PriceMemory>;
  visible: boolean;
  onClose: () => void;
}) {
  if (!visible) return null;
  return <div className="modal-backdrop grocery-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card grocery-item-drawer" role="dialog" aria-modal="true" aria-labelledby="grocery-item-title">
    <SheetHeader titleId="grocery-item-title" title="Add grocery item" description="Add an item to this cart." onCancel={onClose} done={{ label: saving ? "Saving…" : "Add", form: "grocery-item-form", disabled: saving }} />
    <ItemEditor itemDraft={itemDraft} setItemDraft={setItemDraft} saving={saving} onSave={onSave} currency={currency} memory={memory} />
  </section></div>;
}

function ConfirmDialog({
  title,
  text,
  details,
  warning,
  cancel,
  confirm,
  saving,
  danger = false,
  confirmLabel,
  savingLabel,
}: {
  title: string;
  text: string;
  details?: { label: string; value: string }[];
  warning?: string;
  cancel: () => void;
  confirm: () => void;
  saving: boolean;
  danger?: boolean;
  confirmLabel?: string;
  savingLabel?: string;
}) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancel(); }}><section className="modal-card delete-modal ios-alert" role="alertdialog" aria-modal="true" aria-labelledby="grocery-confirm-title"><div className="modal-heading"><div><h2 id="grocery-confirm-title">{title}</h2><p>{text}</p></div><button className="icon-button" onClick={cancel} aria-label="Close"><X size={18} /></button></div>{details && <div className="grocery-confirm-details">{details.map((detail) => <span key={detail.label}>{detail.label}<strong>{detail.value}</strong></span>)}</div>}{warning && <p className="grocery-confirm-warning">{warning}</p>}<div className="modal-actions"><button className="button secondary" onClick={cancel}>Cancel</button><button className={danger ? "danger-button" : "button danger-button"} onClick={confirm} disabled={saving}>{saving ? savingLabel ?? "Removing…" : confirmLabel ?? (danger ? "Delete" : "Remove")}</button></div></section></div>;
}

function ComparisonBars({ label, values }: { label: string; values: { label: string; value: number; formatted: string }[] }) {
  const maximum = Math.max(...values.map((entry) => entry.value), 1);
  return <section className="panel grocery-comparison-chart"><div className="panel-heading"><h2>{label}</h2></div><div className="grocery-bars">{values.map((entry) => <div className="grocery-bar-column" key={entry.label}><strong>{entry.formatted}</strong><span style={{ height: `${Math.max((entry.value / maximum) * 100, entry.value > 0 ? 4 : 0)}%` }} /><small>{entry.label}</small></div>)}</div></section>;
}

function MonthlyComparison({ carts, items }: { carts: Cart[]; items: Item[] }) {
  const monthly = new Map<string, { total: number; unique: number; count: number }>();
  for (const cart of carts) {
    const key = cart.start_date.slice(0, 7);
    const existing = monthly.get(key) ?? { total: 0, unique: 0, count: 0 };
    const cartItems = items.filter((item) => item.cart_id === cart.id);
    existing.total += summarizeItems(cartItems).total;
    existing.unique += new Set(cartItems.map((item) => item.name.toLowerCase())).size;
    existing.count += 1;
    monthly.set(key, existing);
  }
  const points = [...monthly.entries()].sort(([left], [right]) => left.localeCompare(right));
  return <div className="grocery-compare-grid"><ComparisonBars label="Cart total by month" values={points.map(([month, value]) => ({ label: month, value: value.total, formatted: money(value.total) }))} /><ComparisonBars label="Unique item count by month" values={points.map(([month, value]) => ({ label: month, value: value.unique, formatted: String(value.unique) }))} /></div>;
}
