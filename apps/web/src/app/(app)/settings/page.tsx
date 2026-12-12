import type { Metadata } from "next";
import { DeleteAccountDialog } from "@/components/delete-account-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

export default function Settings() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-8 px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
      <h1>Settings</h1>
      <Card className="max-w-2xl">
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
