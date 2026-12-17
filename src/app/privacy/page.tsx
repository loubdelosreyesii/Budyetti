import "@/app/app-styles";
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
        <p className="policy-updated">What we save, where it is kept, and how to delete it</p>
        <h2>What we save</h2>
        <p>When you create an account, we use your email address and password to sign you in. A separate company provides our sign-in and online storage, and it handles your password. Budyetti does not store your password. We save your profile, card details, currency choice, and the income, budget, expense, loan, and grocery records you enter. From your card statements, we save only the details you check and confirm.</p>
        <h2>Your statement files</h2>
        <p>When you add a PDF or photo of a statement, it is read on your own device. The original file is never sent to Budyetti, and we do not keep a copy. You can check and correct the details before anything is saved.</p>
        <h2>Your card details</h2>
        <p>We never ask for your full card number, the security code on your card (CVV), your PIN, or your online banking password. Please do not type them anywhere in Budyetti.</p>
        <h2>Where your information is kept and who can see it</h2>
        <p>Your saved information is kept online by the storage company we use. Budyetti is designed so that other users cannot see your records. The exception is a grocery list you choose to share: people you invite can see and edit its items, and can see your display name and the names of others who joined, but not your income, budget, or cards. The people who run Budyetti are responsible for managing the storage, including who has access to it and how long information is kept.</p>
        <h2>Deleting a card</h2>
        <p>When you move a card to Recently deleted, you have 30 days to bring it back. After that, the card and its statement history are set to be deleted automatically. You can also delete a card right away by typing its name to confirm. This permanently removes the card and all its statements and transactions, and it cannot be undone.</p>
        <h2>Currency</h2>
        <p>Amounts from your statements stay in the currency shown on the statement. Changing your default currency does not convert amounts you have already saved.</p>
      </article>
    </main>
  );
}
