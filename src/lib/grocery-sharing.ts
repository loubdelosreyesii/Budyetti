export const groceryShareTokenCookie = "budyetti-grocery-share-token";
export const groceryShareCartCookie = "budyetti-grocery-share-cart";

export type GroceryShareSession = {
  id: string;
  grocery_cart_id: string;
  access_code: string;
  max_coauthors: number;
  duration_minutes: number;
  expires_at: string;
  is_active: boolean;
  created_at: string;
};

export type GroceryCoauthor = {
  id: string;
  display_name: string;
  status: "ONLINE" | "EDITING" | "DISCONNECTED";
  active_item_id: string | null;
  joined_at?: string;
  last_seen_at?: string;
};

export type SharedGroceryCart = {
  id: string;
  name: string;
  frequency: string;
  start_date: string;
  end_date: string;
  currency: string;
  status: string;
};

export type SharedGroceryItem = {
  id: string;
  cart_id: string;
  name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  in_cart: boolean;
  created_at: string;
  updated_at: string;
};

export type SharedGroceryState = {
  coauthor_id: string;
  display_name: string;
  expires_at: string;
  max_coauthors: number;
  owner_name: string;
  cart: SharedGroceryCart;
  items: SharedGroceryItem[];
  coauthors: GroceryCoauthor[];
};

export type GroceryShareOwnerState = {
  session: GroceryShareSession | null;
  coauthors: GroceryCoauthor[];
};

export function countdown(expiresAt: string, now = Date.now()) {
  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);
  const totalSeconds = Math.floor(remaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export function normalizeAccessCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z2-9]/g, "").replace(/[01IO]/g, "").slice(0, 6);
}

/** Join link that opens the co-author page with the code already filled in. */
export function inviteUrl(origin: string, code: string) {
  return `${origin.replace(/\/+$/, "")}/auth/co-author?code=${normalizeAccessCode(code)}`;
}

/** Invite text for chats that take a whole message (pasted into Messenger, or the share sheet). */
export function inviteMessage(cartName: string, code: string, url: string) {
  return `Join my Budyetti grocery list "${cartName}" — code ${normalizeAccessCode(code)}. Open: ${url}`;
}

/** Messenger's mobile share scheme: opens the Messenger app with the link ready to send. */
export function messengerShareUrl(url: string) {
  return `fb-messenger://share/?link=${encodeURIComponent(url)}`;
}
