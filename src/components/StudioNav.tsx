"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Classic QR" },
  { href: "/artistic", label: "Artistic QR" },
];

export default function StudioNav() {
  const pathname = usePathname();
  return (
    <nav className="mb-6 inline-flex gap-1 rounded-xl bg-gray-100 p-1">
      {LINKS.map((l) => {
        const active = pathname === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium ${
              active ? "bg-white text-black shadow" : "text-gray-600 hover:text-gray-900"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
