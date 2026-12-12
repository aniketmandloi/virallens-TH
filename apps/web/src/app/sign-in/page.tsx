import type { Metadata } from "next";
import { CredentialsForm } from "@/components/credentials-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignIn() {
  return (
    <CredentialsForm
      title="Sign in"
      endpoint="/api/auth/sign-in/email"
      passwordAutoComplete="current-password"
      alternative={{ href: "/sign-up", label: "Create an account" }}
    />
  );
}
