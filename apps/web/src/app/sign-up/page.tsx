import type { Metadata } from "next";
import { CredentialsForm } from "@/components/credentials-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUp() {
  return (
    <CredentialsForm
      title="Create an account"
      endpoint="/api/auth/sign-up/email"
      passwordAutoComplete="new-password"
      passwordHint="At least 8 characters."
      alternative={{ href: "/sign-in", label: "Sign in" }}
    />
  );
}
