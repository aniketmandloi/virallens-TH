import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentDetails } from "@/components/document-details";

export const metadata: Metadata = { title: "Document" };

export default function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-8 px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
      <Suspense
        fallback={
          <p className="rounded-2xl border bg-card p-6 text-muted-foreground shadow-window">
            Loading document…
          </p>
        }
      >
        {params.then(({ id }) => (
          <DocumentDetails key={id} documentId={id} />
        ))}
      </Suspense>
    </main>
  );
}
