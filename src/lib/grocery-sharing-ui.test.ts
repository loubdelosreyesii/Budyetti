import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const auth = readFileSync("src/components/auth-form.tsx", "utf8");
const login = readFileSync("src/components/coauthor-login.tsx", "utf8");
const shared = readFileSync("src/components/shared-grocery-workspace.tsx", "utf8");
const drawer = readFileSync("src/components/grocery-share-drawer.tsx", "utf8");
const grocery = readFileSync("src/components/grocery-module.tsx", "utf8");
const styles = ["globals.css", "app.css"].map((file) => readFileSync(`src/app/${file}`, "utf8")).join("\n");
const migration = readFileSync("supabase/migrations/202612120004_grocery_sharing.sql", "utf8");
const proxy = readFileSync("src/proxy.ts", "utf8");

test("co-author entry is connected to the standard login and guarded workspace", () => {
  assert.match(auth, /Join as Grocery Co-author/);
  assert.match(login, /Join shared grocery list/);
  assert.match(login, /Maximum Users Reached/);
  assert.match(login, /Try again/);
  assert.match(login, /Six character access code/);
  assert.match(shared, /Temporary access\. Restricted strictly to Grocery Items|Shared List • Managed by/);
  assert.match(shared, /EventSource\("\/api\/grocery-share\/events"\)/);
  assert.match(shared, /Your temporary editing session/);
  assert.match(shared, /has ended/);
  assert.match(proxy, /groceryShareTokenCookie/);
  assert.match(proxy, /shared\/groceries/);
});

test("owner grocery controls expose share settings and live presence", () => {
  assert.match(grocery, /<GroceryShareControl/);
  assert.match(grocery, /grocery-row-presence/);
  assert.match(grocery, /postgres_changes/);
  assert.match(grocery, /fallbackRefresh = window\.setInterval/);
  assert.match(drawer, /Regenerate code/);
  assert.match(drawer, /Max Co-authors/);
  assert.match(drawer, /Restricted Access/);
  assert.match(drawer, /setInterval.*load/);
  assert.match(migration, /create table public\.grocery_share_sessions/);
  assert.match(migration, /create table public\.grocery_coauthor_sessions/);
  assert.match(migration, /join_grocery_share/);
  assert.match(migration, /MAX_COAUTHORS/);
  assert.match(migration, /revoke all on public\.grocery_share_sessions/);
  assert.match(migration, /revoke all on public\.grocery_coauthor_sessions/);
  assert.match(migration, /alter publication supabase_realtime add table public\.grocery_items/);
  assert.doesNotMatch(grocery, /grocery-filter-strip/);
  assert.match(grocery, /grocery-mobile-cart-total/);
  assert.doesNotMatch(shared, /grocery-filter-strip/);
  assert.match(shared, /shared-summary-bar/);
  assert.match(styles, /min-width: 701px/);
  assert.match(styles, /max-width: 1024px/);
  assert.match(styles, /grocery-table td \{ min-height: 40px/);
  assert.doesNotMatch(styles, /\.grocery-filter-strip/);
  assert.match(styles, /\.grocery-table td\[data-label="Category"\] \{ display: none; \}/);
  assert.match(styles, /\.shared-summary-bar \{ position: sticky; bottom: 0/);
  assert.match(grocery, /role="switch"/);
  assert.match(shared, /role="switch"/);
  assert.doesNotMatch(grocery, /className="grocery-in-cart-toggle"/);
  assert.doesNotMatch(shared, /className="grocery-in-cart-toggle"/);
  assert.match(styles, /\.grocery-cart-toggle\.checked/);
});

test("owners can send the invite to Messenger and the link pre-fills the code", () => {
  const page = readFileSync("src/app/auth/co-author/page.tsx", "utf8");
  assert.match(drawer, /aria-label="Share invite on Messenger"/);
  assert.match(drawer, /messengerShareUrl\(link\)/);
  assert.match(drawer, /window\.open\("https:\/\/www\.messenger\.com\/", "_blank", "noopener"\)/);
  assert.match(drawer, /navigator\.share\(\{ title: cartName, text: message, url: link \}\)/);
  assert.match(page, /initialCode=\{typeof query\.code === "string" \? query\.code : ""\}/);
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /\/api\/grocery-share\/invite-image\?code=\$\{code\}/);
  assert.match(page, /card: "summary_large_image"/);
  const image = readFileSync("src/app/api/grocery-share/invite-image/route.tsx", "utf8");
  assert.match(image, /import \{ ImageResponse \} from "next\/og";/);
  assert.match(image, /normalizeAccessCode\(request\.nextUrl\.searchParams\.get\("code"\)/);
  assert.match(image, /Join shared grocery list/);
  assert.match(image, /Join list &amp; start editing/);
  assert.match(image, /width: 1200, height: 630/);
  assert.match(login, /normalizeAccessCode\(initialCode\)/);
});

