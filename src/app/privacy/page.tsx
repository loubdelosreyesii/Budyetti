import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";

export default function PrivacyPage() {
  return (
    <main className="policy-page">
      <article className="policy-card">
        <Link href="/auth" className="policy-back"><ArrowLeft size={15} /> Back to account creation</Link>
        <div className="brand auth-brand"><BrandMark size={35} /><span>Budyetti</span></div>
        <h1>Privacy Policy</h1>
        <p className="policy-updated">Budyetti account and statement-data practices</p>
        <h2>Information Budyetti stores</h2>
        <p>When you create an account, Supabase Auth processes your email address and password. Budyetti does not store your password. Your private profile, card details, currency preferences, the income, budget, expense, loan, and grocery records you enter, and only the statement and transaction information you review and confirm may be saved to the configured Supabase project.</p>
        <h2>Statement files</h2>
        <p>PDF and image statements are read and processed in your browser. The original file is not uploaded to Budyetti or retained after processing. Extracted values are shown for you to correct and confirm before structured data is saved.</p>
        <h2>Card data</h2>
        <p>Budyetti does not ask for full credit-card numbers, CVV/security codes, PINs, or online-banking passwords. Do not enter those details in other fields.</p>
        <h2>Storage and access</h2>
        <p>Confirmed information is stored in the Supabase project configured by the service operator. Database row-level security is designed to restrict records to their owner. Deployment operators remain responsible for their Supabase configuration, access, and retention settings.</p>
        <h2>Deletion</h2>
        <p>You may move a card to Recently deleted and recover it for 30 days; after that, a scheduled purge removes it and linked statement history. You may instead permanently delete a card immediately after typing its name. Permanent deletion removes linked statements and transactions.</p>
        <h2>Currency</h2>
        <p>Budyetti keeps imported amounts in the currency shown on the statement. Changing the default currency does not convert existing statement data.</p>
      </article>
    </main>
  );
}
