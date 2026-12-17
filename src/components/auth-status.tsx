import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";

type AuthStatusProps = {
  message: string;
  retryHref: string;
  actionLabel?: string;
};

export function AuthStatus({ message, retryHref, actionLabel = "Try again" }: AuthStatusProps) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand auth-brand"><BrandMark size={35} /><span>Budyetti</span></div>
        <div className="auth-intro">
          <h1>We can&apos;t sign you in right now</h1>
          <p role="alert" className="feedback error">{message}</p>
        </div>
        <Link className="button primary full-width" href={retryHref}>{actionLabel}</Link>
      </section>
    </main>
  );
}
