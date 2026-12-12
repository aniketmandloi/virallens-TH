import { SignOutButton } from "@/components/sign-out-button";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="flex justify-end border-b px-6 py-3">
        <SignOutButton />
      </header>
      {children}
    </>
  );
}
