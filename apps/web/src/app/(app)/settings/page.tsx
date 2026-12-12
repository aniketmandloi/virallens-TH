import type { Metadata } from "next";
import { DeleteAccountDialog } from "@/components/delete-account-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

export default function Settings() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Delete account</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4">
          <p className="text-muted-foreground">
            This removes your account, your documents and their files, and your
            chats. It cannot be undone.
          </p>
          <DeleteAccountDialog />
        </CardContent>
      </Card>
    </main>
  );
}
