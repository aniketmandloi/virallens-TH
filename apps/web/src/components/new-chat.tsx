"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Chat } from "@/components/chat";
import { DocumentFilter } from "@/components/document-filter";
import { fetchDocuments } from "@/components/document-library";

const heading = (
  <h1 className="text-2xl font-semibold">Chat with your documents</h1>
);

export function NewChat({
  preselectedDocumentId,
}: {
  preselectedDocumentId?: string;
}) {
  const router = useRouter();
  const preselectedIds = preselectedDocumentId ? [preselectedDocumentId] : [];
  const [chosenIds, setChosenIds] = useState(preselectedIds);
  const [documents, setDocuments] =
    useState<Awaited<ReturnType<typeof fetchDocuments>>>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    void fetchDocuments().then((list) => {
      setLoadFailed(!list);
      if (list) setDocuments(list);
    });
  }, []);

  const readyDocuments = documents?.filter(({ status }) => status === "ready");
  if (!readyDocuments?.length) {
    return (
      <div className="m-auto flex max-w-md flex-col items-center gap-2 text-center">
        {heading}
        {loadFailed && (
          <p role="alert" className="text-destructive">
            Could not load your documents. Reload the page to try again.
          </p>
        )}
        {readyDocuments && (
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
      documentIds={chosenIds.length > 0 ? chosenIds : undefined}
      onAnswered={({ id }) => {
        setChosenIds(preselectedIds);
        router.push(`/threads/${id}`);
      }}
      filter={
        <DocumentFilter
          documents={readyDocuments}
          chosenIds={chosenIds}
          onChange={setChosenIds}
        />
      }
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
