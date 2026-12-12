"use client";

import { put, type HandleUploadBody } from "@vercel/blob/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { DeleteDocumentDialog } from "@/components/delete-document-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type DocumentSummary = {
  id: string;
  name: string;
  versionId: string;
  status: "processing" | "ready" | "failed";
  failureReason: string | null;
  createdAt: string;
  citingReplies: number;
};

const statusBadges = {
  processing: <Badge variant="secondary">Processing</Badge>,
  ready: <Badge>Ready</Badge>,
  failed: <Badge variant="destructive">Failed</Badge>,
};

const unexpectedError = "Could not upload the file. Try again.";

// The Blob client's own `upload` requests the token too, but hides the api's reason for refusing.
async function requestUploadToken(
  versionId: string,
  pathname: string,
  file: File,
): Promise<{ clientToken?: string; error?: string }> {
  const body: HandleUploadBody = {
    type: "blob.generate-client-token",
    payload: {
      pathname,
      clientPayload: JSON.stringify({
        versionId,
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

export function DocumentLibrary() {
  const fileInput = useRef<HTMLInputElement>(null);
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

  const isProcessing = documents?.some(({ status }) => status === "processing");
  useEffect(() => {
    if (!isProcessing) return;
    const timer = setInterval(
      () => void fetchDocuments().then(showDocuments),
      2000,
    );
    return () => clearInterval(timer);
  }, [isProcessing, showDocuments]);

  async function uploadDocument(file: File) {
    setIsUploading(true);
    setUploadError(null);
    const versionId = crypto.randomUUID();
    const pathname = `${versionId}/${file.name}`;
    const { clientToken, error } = await requestUploadToken(
      versionId,
      pathname,
      file,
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
      <div className="flex items-start justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Documents</h1>
          <p className="text-sm text-muted-foreground">
            TXT or Markdown files, up to 20 MB each and 100 MB in total.
          </p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".txt,.md,.markdown"
          aria-label="Document file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared so that choosing the same file again is a change.
            event.target.value = "";
            if (file) void uploadDocument(file);
          }}
        />
        <Button
          size="lg"
          disabled={isUploading}
          onClick={() => fileInput.current?.click()}
        >
          {isUploading ? "Uploading…" : "Upload document"}
        </Button>
      </div>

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
        <p className="text-sm text-muted-foreground">Loading documents…</p>
      )}
      {documents?.length === 0 && (
        <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed p-12 text-center">
          <p className="font-medium">No documents yet</p>
          <p className="text-sm text-muted-foreground">
            Upload a file to start asking questions about it.
          </p>
        </div>
      )}
      {documents && documents.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-full">Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Uploaded</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {documents.map((document) => (
              <TableRow key={document.id}>
                <TableCell className="whitespace-normal">
                  {document.status === "ready" ? (
                    <a
                      href={`/api/documents/${document.id}/versions/${document.versionId}/file`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium break-all underline-offset-4 hover:underline"
                    >
                      {document.name}
                    </a>
                  ) : (
                    <span className="font-medium break-all">
                      {document.name}
                    </span>
                  )}
                  {document.failureReason && (
                    <p className="text-destructive">{document.failureReason}</p>
                  )}
                </TableCell>
                <TableCell>{statusBadges[document.status]}</TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(document.createdAt).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <DeleteDocumentDialog
                    document={document}
                    onDeleted={async () =>
                      showDocuments(await fetchDocuments())
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
