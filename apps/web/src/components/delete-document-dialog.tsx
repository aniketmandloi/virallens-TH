"use client";

import { useActionState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

function describeLoss(citingReplies: number) {
  if (citingReplies === 0) {
    return "This removes the document and all its versions. No answers cite it.";
  }
  const answers =
    citingReplies === 1
      ? "1 answer that cites it"
      : `${citingReplies} answers that cite it`;
  return `This removes the document, all its versions, and ${answers}.`;
}

export function DeleteDocumentDialog({
  document,
  onDeleted,
}: {
  document: { id: string; name: string; citingReplies: number };
  onDeleted: () => Promise<void>;
}) {
  const [error, action, isPending] = useActionState(async () => {
    const response = await fetch(`/api/documents/${document.id}`, {
      method: "DELETE",
    }).catch(() => null);
    // A 404 means that it was already deleted, in another tab.
    if (!response?.ok && response?.status !== 404) {
      return "Could not delete the document. Try again.";
    }
    await onDeleted();
    return null;
  }, null);

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" size="sm" />}>
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">
            Delete {document.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {describeLoss(document.citingReplies)} It cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <form action={action}>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={isPending}>
              {isPending ? "Deleting…" : "Delete document"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
