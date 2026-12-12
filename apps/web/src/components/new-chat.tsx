"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Chat } from "@/components/chat";
import { DocumentFilter } from "@/components/document-filter";
import { fetchDocuments } from "@/components/document-library";
import { buttonVariants } from "@/components/ui/button";

const heading = (
  <h1 className="lg:text-6xl">
    Chat with{" "}
    <span className="relative inline-block whitespace-nowrap">
      your documents
      <svg
        aria-hidden="true"
        viewBox="0 0 300 16"
        preserveAspectRatio="none"
        fill="none"
        className="absolute top-full left-0 h-[0.22em] w-full text-primary"
      >
        <path
          d="M3 9C62 3 138 2 201 4s82 4 96 2C238 7 184 10 131 14"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  </h1>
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
      <div className="m-auto flex max-w-2xl flex-col items-center gap-7 py-12 text-center">
        {heading}
        {loadFailed && (
          <p role="alert" className="text-destructive">
            Could not load your documents. Reload the page to try again.
          </p>
        )}
        {readyDocuments && (
          <>
            <p className="max-w-md text-balance text-muted-foreground">
              Upload a document first. You can ask questions as soon as it is
              ready.
            </p>
            <Link
              href="/documents"
              className={cn(buttonVariants({ size: "lg" }))}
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
      <div className="m-auto flex max-w-2xl flex-col items-center gap-7 py-12 text-center">
        {heading}
        <p className="max-w-md text-balance text-muted-foreground">
          Every answer cites the passages it came from. If your documents
          don&apos;t have the answer, you&apos;ll be told so.
        </p>
      </div>
    </Chat>
  );
}
