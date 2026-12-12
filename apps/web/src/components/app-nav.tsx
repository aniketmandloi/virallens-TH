"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { Suspense } from "react";

const pages = [
  { href: "/", label: "Chat", segment: "(chat)" },
  { href: "/documents", label: "Documents", segment: "documents" },
  { href: "/settings", label: "Settings", segment: "settings" },
];

function NavLinks({ currentSegment }: { currentSegment?: string | null }) {
  return pages.map(({ href, label, segment }) => (
    <Link
      key={href}
      href={href}
      aria-current={segment === currentSegment ? "true" : undefined}
      className="relative py-1.5 text-muted-foreground transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full hover:text-foreground aria-[current=true]:text-foreground aria-[current=true]:after:bg-primary"
    >
      {label}
    </Link>
  ));
}

function CurrentNavLinks() {
  return <NavLinks currentSegment={useSelectedLayoutSegment()} />;
}

export function AppNav() {
  return (
    <nav className="flex gap-5 text-[0.9375rem] font-[550] sm:gap-7">
      <Suspense fallback={<NavLinks />}>
        <CurrentNavLinks />
      </Suspense>
    </nav>
  );
}
