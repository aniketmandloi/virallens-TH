"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";

async function signOut() {
  const response = await fetch("/api/auth/sign-out", { method: "POST" }).catch(
    () => null,
  );
  if (!response?.ok) return "Could not sign you out. Try again.";
  // A full page load drops the private pages held in the router's cache.
  window.location.replace("/sign-in");
  return null;
}

export function SignOutButton() {
  const [error, action, isPending] = useActionState(signOut, null);

  return (
    <form action={action} className="flex items-center gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={isPending}>
        Sign out
      </Button>
    </form>
  );
}
