import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentDetails } from "@/components/document-details";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Document" };

export default function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-8 px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
      <Suspense
        fallback={
          <Card>
            <CardContent>
              <p className="text-base text-muted-foreground">
                Loading document…
              </p>
            </CardContent>
          </Card>
        }
      >
        {params.then(({ id }) => (
          <DocumentDetails key={id} documentId={id} />
        ))}
      </Suspense>
    </main>
  );
}
