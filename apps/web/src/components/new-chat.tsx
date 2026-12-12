"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Chat } from "@/components/chat";
import { fetchDocuments } from "@/components/document-library";

const heading = (
  <h1 className="text-2xl font-semibold">Chat with your documents</h1>
);

export function NewChat() {
  const router = useRouter();
  const [canAsk, setCanAsk] = useState<boolean | null>(null);

  useEffect(() => {
    void fetchDocuments().then((documents) =>
      // When the list can't be loaded, asking still works or explains why not.
      setCanAsk(documents?.some(({ status }) => status === "ready") ?? true),
    );
  }, []);

  if (!canAsk) {
    return (
      <div className="m-auto flex max-w-md flex-col items-center gap-2 text-center">
        {heading}
        {canAsk === false && (
          <>
            <p className="text-muted-foreground">
              Upload a document first. You can ask questions as soon as it is
              ready.
            </p>
            <Link
              href="/documents"
              className="font-medium underline underline-offset-4"
            >
              Upload a document
            </Link>
          </>
        )}
      </div>
    );
  }

  return (
    <Chat
      messages={[]}
      endpoint="/api/threads"
      onAnswered={({ id }) => router.push(`/threads/${id}`)}
    >
      <div className="m-auto flex max-w-md flex-col items-center gap-2 text-center">
        {heading}
        <p className="text-muted-foreground">
          Every answer cites the passages it came from. If your documents
          don&apos;t have the answer, you&apos;ll be told so.
        </p>
      </div>
    </Chat>
  );
}
