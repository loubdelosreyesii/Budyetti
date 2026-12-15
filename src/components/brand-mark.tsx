import Image from "next/image";

/** The Budyetti app icon (yeti with a safe), sized by the surrounding .brand-mark rules. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <span className="brand-mark brand-logo">
      <Image src="/brand/budyetti-icon-128.png" alt="" width={size} height={size} priority />
    </span>
  );
}
