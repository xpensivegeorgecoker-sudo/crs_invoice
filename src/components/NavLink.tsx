"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`block rounded-md px-2.5 py-2 text-[13.5px] transition-colors ${
        active
          ? "bg-accent text-white font-medium"
          : "text-rail-ink hover:bg-white/6 hover:text-white"
      }`}
    >
      {children}
    </Link>
  );
}
