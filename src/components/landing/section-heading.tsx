import { muted, sectionTitle } from "./ui";

export function SectionHeading({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto mb-8 max-w-2xl text-center sm:mb-10">
      <h2 id={id} className={sectionTitle}>{title}</h2>
      {children && <p className={`mt-3 text-base sm:text-lg ${muted}`}>{children}</p>}
    </div>
  );
}
