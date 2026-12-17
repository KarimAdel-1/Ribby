import Image from "next/image";
import Link from "next/link";
import brandMark from "@/assets/ribby-mark-128.png";
import wordmark from "@/assets/ribby-wordmark.png";
import { site } from "@/lib/site";
import { cx } from "./ui";

/** The Ribby mark: the blue frog with white eyes. Decorative. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <Image src={brandMark} alt="" className={cx("h-7 w-7 shrink-0 object-contain", className)} />
  );
}

/** The Ribby wordmark (the blue frog and "Ribby"), linked home. */
export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cx("flex shrink-0 items-center", className)}>
      <Image src={wordmark} alt={site.name} priority className="h-6 w-auto" />
    </Link>
  );
}
