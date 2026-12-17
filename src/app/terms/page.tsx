import "@/app/app-styles";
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
        <p className="policy-updated">What to know before you use Budyetti</p>
        <h2>What Budyetti is for</h2>
        <p>Budyetti helps you keep track of your budget, income, expenses, loans, groceries, and credit card statements. It is a budgeting tool. It does not give financial, legal, tax, or credit advice, and it does not make payments or contact your bank.</p>
        <h2>Check your statement details</h2>
        <p>When Budyetti reads a PDF or photo of a statement, it can miss things or get them wrong. Compare every balance, date, interest amount, and transaction with your original statement before you confirm. You are responsible for your payment decisions and for paying on time.</p>
        <h2>Keeping your account safe</h2>
        <p>Use your own email address, choose a password with at least 8 characters, and do not share your sign-in details. Never enter card security codes (CVV), PINs, or banking passwords in Budyetti.</p>
        <h2>Your information and deleting cards</h2>
        <p>You choose which statement details to save. If you move a card to Recently deleted, you have 30 days to bring it back before it is set to be permanently deleted. If you choose to delete a card permanently, the card and its linked records are removed right away, and this cannot be undone. Our <Link href="/privacy">Privacy Policy</Link> explains how we handle your information.</p>
        <h2>Changes and downtime</h2>
        <p>Budyetti is still being improved, so it may change or be unavailable at times. Keep your original statements, and always check your bank or card company’s official channels for your correct balance and how to pay.</p>
      </article>
    </main>
  );
}
