import type { Metadata } from "next";
import { Suspense } from "react";
import { SavedChat } from "@/components/saved-chat";

export const metadata: Metadata = { title: "Chat" };

export default function ThreadPage({ params }: PageProps<"/threads/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-6 sm:px-8 sm:pt-10">
      <Suspense
        fallback={<p className="text-muted-foreground">Loading chat…</p>}
      >
        {params.then(({ id }) => (
          <SavedChat key={id} threadId={id} />
        ))}
      </Suspense>
    </main>
  );
}
