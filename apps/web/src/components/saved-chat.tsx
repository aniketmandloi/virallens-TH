"use client";

import { useEffect, useState } from "react";
import { Chat, type Thread } from "@/components/chat";
import { SavedDocumentFilter } from "@/components/document-filter";
import { fetchDocuments } from "@/components/document-library";

export function SavedChat({ threadId }: { threadId: string }) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [documents, setDocuments] =
    useState<Awaited<ReturnType<typeof fetchDocuments>>>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadThread() {
      const response = await fetch(`/api/threads/${threadId}`).catch(
        () => null,
      );
      if (response?.ok) {
        setThread(await response.json());
      } else {
        if (response?.status === 404) setThread(null);
        setError(
          response?.status === 404
            ? "This chat doesn't exist."
            : "Could not load this chat. Reload the page to try again.",
        );
      }
    }
    void loadThread();
  }, [threadId]);

  const chosenIds = thread?.documentFilter;
  useEffect(() => {
    if (chosenIds) void fetchDocuments().then(setDocuments);
  }, [chosenIds]);

  if (!thread) {
    return error ? (
      <p role="alert" className="text-destructive">
        {error}
      </p>
    ) : (
      <p className="text-muted-foreground">Loading chat…</p>
    );
  }

  return (
    <Chat
      messages={thread.messages}
      endpoint={`/api/threads/${threadId}/messages`}
      filter={
        chosenIds &&
        documents && (
          <SavedDocumentFilter documents={documents} chosenIds={chosenIds} />
        )
      }
      onAnswered={({ messages }) =>
        setThread({ ...thread, messages: [...thread.messages, ...messages] })
      }
    />
  );
}
