import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentDetails } from "@/components/document-details";

export const metadata: Metadata = { title: "Document" };

export default function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-6">
      <Suspense
        fallback={<p className="text-muted-foreground">Loading document…</p>}
      >
        {params.then(({ id }) => (
          <DocumentDetails key={id} documentId={id} />
        ))}
      </Suspense>
    </main>
  );
}
