"use client";

import { put, type HandleUploadBody } from "@vercel/blob/client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DeleteDocumentDialog } from "@/components/delete-document-dialog";
import { SameNameDialog } from "@/components/same-name-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type VersionState = {
  version: number;
  status: "processing" | "ready" | "failed";
  failureReason: string | null;
};

export type DocumentSummary = VersionState & {
  id: string;
  name: string;
  versionId: string;
  pageCount: number | null;
  unsearchablePages: number[];
  updatedAt: string;
  // A later upload that hasn't replaced the version above.
  newVersion: VersionState | null;
  citingReplies: number;
};

export const statusBadges = {
  processing: <Badge variant="secondary">Processing</Badge>,
  ready: <Badge variant="accent">Ready</Badge>,
  failed: <Badge variant="destructive">Failed</Badge>,
};

const listFormat = new Intl.ListFormat("en-GB");

export function describeUnsearchablePages(pages: number[]) {
  return pages.length === 1
    ? `Page ${pages[0]} has no text and can't be searched`
    : `Pages ${listFormat.format(pages.map(String))} have no text and can't be searched`;
}

export function describeVersion({ version, updatedAt }: DocumentSummary) {
  const date = new Date(updatedAt).toLocaleDateString();
  return `Version ${version} · ${version === 1 ? "uploaded" : "updated"} ${date}`;
}

const unexpectedError = "Could not upload the file. Try again.";

// The Blob client's own `upload` requests the token too, but hides the api's reason for refusing.
async function requestUploadToken(
  versionId: string,
  pathname: string,
  file: File,
  documentId?: string,
): Promise<{ clientToken?: string; error?: string }> {
  const body: HandleUploadBody = {
    type: "blob.generate-client-token",
    payload: {
      pathname,
      clientPayload: JSON.stringify({
        versionId,
        documentId,
        fileName: file.name,
        sizeBytes: file.size,
      }),
      multipart: false,
    },
  };
  try {
    const response = await fetch("/api/uploads/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status >= 500) return { error: unexpectedError };
    return await response.json();
  } catch {
    return { error: unexpectedError };
  }
}

export async function fetchDocuments() {
  const response = await fetch("/api/documents").catch(() => null);
  if (!response?.ok) return null;
  const { documents }: { documents: DocumentSummary[] } = await response.json();
  return documents;
}

export function NewVersionNote({
  currentVersion,
  newVersion: { version, status, failureReason },
}: {
  currentVersion: number;
  newVersion: VersionState;
}) {
  return status === "failed" ? (
    <p className="text-destructive">
      Version {version} failed: {failureReason} Answers still come from version{" "}
      {currentVersion}.
    </p>
  ) : (
    <p className="text-muted-foreground">
      Processing version {version}. Until it is ready, answers come from version{" "}
      {currentVersion}.
    </p>
  );
}

export function DocumentLibrary() {
  const fileInput = useRef<HTMLInputElement>(null);
  // The document that the next chosen file is a new version of, if any.
  const versionedDocumentId = useRef<string>(undefined);
  const [sameName, setSameName] = useState<{
    file: File;
    document: DocumentSummary;
  } | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const showDocuments = useCallback((list: DocumentSummary[] | null) => {
    setLoadFailed(!list);
    if (list) setDocuments(list);
  }, []);

  useEffect(() => {
    void fetchDocuments().then(showDocuments);
  }, [showDocuments]);

  const isProcessing = documents?.some(
    ({ status, newVersion }) =>
      status === "processing" || newVersion?.status === "processing",
  );
  useEffect(() => {
    if (!isProcessing) return;
    const timer = setInterval(
      () => void fetchDocuments().then(showDocuments),
      2000,
    );
    return () => clearInterval(timer);
  }, [isProcessing, showDocuments]);

  function chooseFile(documentId?: string) {
    versionedDocumentId.current = documentId;
    fileInput.current?.click();
  }

  function handleChosenFile(file: File) {
    const documentId = versionedDocumentId.current;
    const document = documents?.find(({ name }) => name === file.name);
    if (!documentId && document) setSameName({ file, document });
    else void uploadDocument(file, documentId);
  }

  async function uploadDocument(file: File, documentId?: string) {
    setSameName(null);
    setIsUploading(true);
    setUploadError(null);
    const versionId = crypto.randomUUID();
    const pathname = `${versionId}/${file.name}`;
    const { clientToken, error } = await requestUploadToken(
      versionId,
      pathname,
      file,
      documentId,
    );
    if (!clientToken) {
      setUploadError(error ?? unexpectedError);
      setIsUploading(false);
      return;
    }
    showDocuments(await fetchDocuments());
    const uploaded = await put(pathname, file, {
      access: "private",
      token: clientToken,
    }).catch(() => null);
    if (!uploaded) setUploadError(unexpectedError);
    setIsUploading(false);
    // Also after a failed upload, because processing then finds no file and marks the document
    // failed. The list shows how processing ended, so the answer is not read.
    await fetch(`/api/documents/${versionId}/process`, {
      method: "POST",
    }).catch(() => setUploadError(unexpectedError));
    showDocuments(await fetchDocuments());
  }

  return (
    <>
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-3">
          <h1>Documents</h1>
          <p className="text-muted-foreground">
            PDF, DOCX, TXT or Markdown files, up to 20 MB each and 100 MB in
            total.
          </p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown"
          aria-label="Document file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared so that choosing the same file again is a change.
            event.target.value = "";
            if (file) handleChosenFile(file);
          }}
        />
        <Button size="lg" disabled={isUploading} onClick={() => chooseFile()}>
          {isUploading ? "Uploading…" : "Upload document"}
        </Button>
      </div>

      {sameName && (
        <SameNameDialog
          name={sameName.document.name}
          onNewVersion={() =>
            void uploadDocument(sameName.file, sameName.document.id)
          }
          onSeparateDocument={() => void uploadDocument(sameName.file)}
          onCancel={() => setSameName(null)}
        />
      )}

      {uploadError && (
        <p role="alert" className="text-sm text-destructive">
          {uploadError}
        </p>
      )}
      {loadFailed && (
        <p role="alert" className="text-sm text-destructive">
          Could not load your documents. Reload the page to try again.
        </p>
      )}

      {!documents && !loadFailed && (
        <Card>
          <CardContent>
            <p className="text-base text-muted-foreground">
              Loading documents…
            </p>
          </CardContent>
        </Card>
      )}
      {documents?.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-input bg-card px-6 py-16 text-center">
          <p className="text-xl font-semibold tracking-tight">
            No documents yet
          </p>
          <p className="text-muted-foreground">
            Upload a file to start asking questions about it.
          </p>
        </div>
      )}
      {documents && documents.length > 0 && (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-full">Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.map((document) => (
                <TableRow key={document.id}>
                  <TableCell className="min-w-56 whitespace-normal">
                    <Link
                      href={`/documents/${document.id}`}
                      className="text-base font-semibold break-all underline-offset-4 hover:underline"
                    >
                      {document.name}
                    </Link>
                    {document.failureReason && (
                      <p className="text-destructive">
                        {document.failureReason}
                      </p>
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
                  </TableCell>
                  <TableCell>
                    {statusBadges[document.status]}
                    {document.pageCount && (
                      <span className="ml-2 text-muted-foreground">
                        {document.pageCount}{" "}
                        {document.pageCount === 1 ? "page" : "pages"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {describeVersion(document)}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isUploading}
                        onClick={() => chooseFile(document.id)}
                      >
                        Upload new version
                      </Button>
                      <DeleteDocumentDialog
                        document={document}
                        onDeleted={async () =>
                          showDocuments(await fetchDocuments())
                        }
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
