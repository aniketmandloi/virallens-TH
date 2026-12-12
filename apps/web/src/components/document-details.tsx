"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { postQuestion } from "@/components/chat";
import {
  describeUnsearchablePages,
  describeVersion,
  NewVersionNote,
  statusBadges,
  type DocumentSummary,
} from "@/components/document-library";
import { CitedText, SourceCard, type Citation } from "@/components/reply";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type OverviewCitation = Omit<Citation, "replacedBy">;

type DocumentDetails = DocumentSummary & {
  overview: string | null;
  overviewCitations: OverviewCitation[] | null;
  suggestedQuestions: string[] | null;
  overviewFailureReason: string | null;
};

type LoadedDocument = { document?: DocumentDetails | null; error?: string };

async function fetchDocument(documentId: string): Promise<LoadedDocument> {
  const response = await fetch(`/api/documents/${documentId}`).catch(
    () => null,
  );
  if (response?.ok) return { document: await response.json() };
  if (response?.status === 404) {
    return { document: null, error: "This document doesn't exist." };
  }
  return {
    error: "Could not load this document. Reload the page to try again.",
  };
}

function Overview({
  text,
  citations,
}: {
  text: string;
  citations: OverviewCitation[];
}) {
  const toCardId = (marker: number | string) => `overview-source-${marker}`;
  return (
    <>
      <p className="max-w-prose leading-[1.7] break-words whitespace-pre-line">
        <CitedText text={text} toCardId={toCardId} />
      </p>
      <h3 className="text-sm font-semibold text-muted-foreground">Sources</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {citations.map((citation) => (
          <SourceCard
            key={citation.chunkId}
            id={toCardId(citation.marker)}
            citation={{ ...citation, replacedBy: null }}
            isCited
          />
        ))}
      </div>
    </>
  );
}

function MissingOverview({
  versionId,
  failureReason,
  onRetried,
}: {
  versionId: string;
  failureReason: string | null;
  onRetried: () => Promise<void>;
}) {
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  async function retry() {
    setIsRetrying(true);
    const response = await fetch(`/api/documents/${versionId}/overview`, {
      method: "POST",
    }).catch(() => null);
    await onRetried();
    setRetryError(response?.ok ? null : "Could not retry the overview.");
    setIsRetrying(false);
  }

  if (isRetrying || !failureReason) {
    return (
      <p role="status" className="animate-pulse text-muted-foreground">
        Writing the overview… You can already ask questions about this document.
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <p>{failureReason}</p>
      {retryError && (
        <p role="alert" className="text-sm text-destructive">
          {retryError}
        </p>
      )}
      <Button variant="outline" onClick={() => void retry()}>
        Try again
      </Button>
    </div>
  );
}

function SuggestedQuestions({
  documentId,
  questions,
}: {
  documentId: string;
  questions: string[];
}) {
  const router = useRouter();
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(question: string) {
    setIsAsking(true);
    setError(null);
    const { turn, error } = await postQuestion("/api/threads", question, [
      documentId,
    ]);
    if (turn) router.push(`/threads/${turn.id}`);
    else setError(error ?? null);
    setIsAsking(false);
  }

  return (
    <section className="lg:w-80 lg:shrink-0">
      <Card className="gap-4">
        <CardHeader>
          <CardTitle>
            <h2>Suggested questions</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-base">
          {questions.map((question) => (
            <Button
              key={question}
              variant="outline"
              className="h-auto justify-start rounded-xl px-4 py-3 text-left font-medium whitespace-normal"
              disabled={isAsking}
              onClick={() => void ask(question)}
            >
              {question}
            </Button>
          ))}
          {isAsking && (
            <p role="status" className="animate-pulse text-muted-foreground">
              Searching your documents…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

export function DocumentDetails({ documentId }: { documentId: string }) {
  const [document, setDocument] = useState<DocumentDetails | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showDocument = useCallback((result: LoadedDocument) => {
    // A failed load keeps what is already on the page.
    if (result.document !== undefined) setDocument(result.document);
    setError(result.error ?? null);
  }, []);

  useEffect(() => {
    void fetchDocument(documentId).then(showDocument);
  }, [documentId, showDocument]);

  const isChanging =
    document?.status === "processing" ||
    document?.newVersion?.status === "processing" ||
    (document?.status === "ready" &&
      !document.overview &&
      !document.overviewFailureReason);
  useEffect(() => {
    if (!isChanging) return;
    const timer = setInterval(
      () => void fetchDocument(documentId).then(showDocument),
      2000,
    );
    return () => clearInterval(timer);
  }, [isChanging, documentId, showDocument]);

  const errorMessage = error && (
    <Card>
      <CardContent>
        <p role="alert" className="text-base text-destructive">
          {error}
        </p>
      </CardContent>
    </Card>
  );
  if (!document) {
    return (
      errorMessage || (
        <Card>
          <CardContent>
            <p className="text-base text-muted-foreground">Loading document…</p>
          </CardContent>
        </Card>
      )
    );
  }

  return (
    <>
      {errorMessage}
      <header className="flex flex-col gap-4">
        <Link
          href="/documents"
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          ← All documents
        </Link>
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between sm:gap-6">
          <h1 className="text-3xl break-all sm:text-4xl">{document.name}</h1>
          {document.status === "ready" && (
            <a
              href={`/api/documents/${document.id}/versions/${document.versionId}/file`}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              Open file
            </a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {statusBadges[document.status]}
          <span>{describeVersion(document)}</span>
          {document.pageCount && (
            <span>
              {document.pageCount} {document.pageCount === 1 ? "page" : "pages"}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1 text-sm">
          {document.failureReason && (
            <p className="text-destructive">{document.failureReason}</p>
          )}
          {document.newVersion && (
            <NewVersionNote
              currentVersion={document.version}
              newVersion={document.newVersion}
            />
          )}
          {document.unsearchablePages.length > 0 && (
            <p className="text-muted-foreground">
              {describeUnsearchablePages(document.unsearchablePages)}
            </p>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {document.status === "ready" && (
          <section className="min-w-0 lg:flex-1">
            <Card className="gap-4">
              <CardHeader>
                <CardTitle>
                  <h2>Overview</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-base">
                {document.overview ? (
                  <Overview
                    text={document.overview}
                    citations={document.overviewCitations ?? []}
                  />
                ) : (
                  <MissingOverview
                    versionId={document.versionId}
                    failureReason={document.overviewFailureReason}
                    onRetried={async () =>
                      showDocument(await fetchDocument(documentId))
                    }
                  />
                )}
              </CardContent>
            </Card>
          </section>
        )}
        {document.suggestedQuestions && (
          <SuggestedQuestions
            documentId={document.id}
            questions={document.suggestedQuestions}
          />
        )}
      </div>
    </>
  );
}
