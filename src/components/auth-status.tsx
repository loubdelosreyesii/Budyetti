import Link from "next/link";
import { Leaf } from "lucide-react";

type AuthStatusProps = {
  message: string;
  retryHref: string;
  actionLabel?: string;
};

export function AuthStatus({ message, retryHref, actionLabel = "Try again" }: AuthStatusProps) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand auth-brand"><span className="brand-mark"><Leaf size={22} /></span><span>Budyetti</span></div>
        <div className="auth-intro">
          <h1>Authentication unavailable</h1>
          <p role="alert" className="feedback error">{message}</p>
        </div>
        <Link className="button primary full-width" href={retryHref}>{actionLabel}</Link>
      </section>
    </main>
  );
}
