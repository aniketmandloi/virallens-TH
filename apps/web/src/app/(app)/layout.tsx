import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="flex items-center justify-between border-b px-6 py-3">
        <nav className="flex gap-6 text-sm font-medium">
          <Link href="/" className="hover:underline">
            Chat
          </Link>
          <Link href="/documents" className="hover:underline">
            Documents
          </Link>
          <Link href="/settings" className="hover:underline">
            Settings
          </Link>
        </nav>
        <SignOutButton />
      </header>
      {children}
    </>
  );
}
