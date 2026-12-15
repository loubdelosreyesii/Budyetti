import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";

export default function TermsPage() {
  return (
    <main className="policy-page">
      <article className="policy-card">
        <Link href="/auth" className="policy-back"><ArrowLeft size={15} /> Back to account creation</Link>
        <div className="brand auth-brand"><BrandMark size={35} /><span>Budyetti</span></div>
        <h1>Terms of Use</h1>
        <p className="policy-updated">Basic terms for using Budyetti</p>
        <h2>Purpose of the service</h2>
        <p>Budyetti helps organize credit-card statements and related transactions. It is an informational budgeting tool, not financial, legal, tax, or credit advice. It does not make payments or contact your bank.</p>
        <h2>Review extracted information</h2>
        <p>PDF and image extraction may be incomplete or incorrect. Check every balance, date, interest amount, and transaction against the original statement before confirming it. You are responsible for payment decisions and due dates.</p>
        <h2>Account security</h2>
        <p>Use an email address you control, choose a password of at least eight characters, and keep your sign-in credentials private. Do not enter card security codes, PINs, or banking passwords.</p>
        <h2>Your data and deletion</h2>
        <p>You choose which extracted details to save. Card archiving allows recovery for 30 days before scheduled permanent deletion. Immediate permanent deletion removes the card and linked records and cannot be undone. See the <Link href="/privacy">Privacy Policy</Link> for data handling details.</p>
        <h2>Availability</h2>
        <p>Keep your original statements and use your card issuer’s official channels for authoritative balances and payment instructions. Budyetti may be unavailable or change as it is developed.</p>
      </article>
    </main>
  );
}
