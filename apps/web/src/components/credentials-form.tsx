"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PaperNotes } from "@/components/paper-notes";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const errorMessages: Partial<Record<string, string>> = {
  VALIDATION_ERROR: "Enter a valid email address.",
  INVALID_EMAIL_OR_PASSWORD: "Wrong email or password.",
  PASSWORD_TOO_SHORT: "Password must be at least 8 characters.",
  PASSWORD_TOO_LONG: "Password must be at most 128 characters.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "An account with this email already exists. Sign in instead.",
};

const unexpectedError =
  "Something went wrong. Wait a few seconds and try again.";

async function submitCredentials(
  endpoint: string,
  email: string,
  password: string,
) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Better Auth requires a name at sign-up, and the form doesn't ask for one.
      body: JSON.stringify({ name: "", email, password }),
    });
    if (response.ok) return null;
    const { code }: { code?: string } = await response.json();
    return errorMessages[code ?? ""] ?? unexpectedError;
  } catch {
    return unexpectedError;
  }
}

export function CredentialsForm({
  title,
  endpoint,
  passwordAutoComplete,
  passwordHint,
  alternative,
}: {
  title: string;
  endpoint: string;
  passwordAutoComplete: "current-password" | "new-password";
  passwordHint?: string;
  alternative: { href: string; label: string };
}) {
  const [{ email, error }, action, isPending] = useActionState(
    async (
      _previous: { email: string; error: string | null },
      form: FormData,
    ) => {
      const email = String(form.get("email"));
      const error = await submitCredentials(
        endpoint,
        email,
        String(form.get("password")),
      );
      // A full page load, because the router may have cached the redirect to sign-in.
      if (!error) window.location.replace("/");
      return { email, error };
    },
    { email: "", error: null },
  );

  return (
    <main className="flex flex-1 items-center justify-center gap-16 px-4 py-10">
      <Card className="w-full max-w-md sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <CardTitle>
            <h1 className="sm:text-4xl">{title}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form action={action} className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={email}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={passwordAutoComplete}
                aria-describedby={passwordHint && "password-hint"}
                required
              />
              {passwordHint && (
                <p id="password-hint" className="text-muted-foreground">
                  {passwordHint}
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" disabled={isPending}>
              {title}
            </Button>
          </form>
        </CardContent>
        <CardFooter>
          <Link
            href={alternative.href}
            className="font-semibold text-primary underline underline-offset-4"
          >
            {alternative.label}
          </Link>
        </CardFooter>
      </Card>
      <PaperNotes />
    </main>
  );
}
