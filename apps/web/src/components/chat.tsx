"use client";

import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Reply, type Message } from "@/components/reply";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type Thread = {
  id: string;
  title: string;
  documentFilter: string[] | null;
  messages: Message[];
};

const unexpectedError = "Could not answer the question. Try again.";

export async function postQuestion(
  endpoint: string,
  question: string,
  documentIds?: string[],
): Promise<{ turn?: Thread; error?: string }> {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, documentIds }),
    });
    if (response.ok) return { turn: await response.json() };
    if (response.status >= 500) return { error: unexpectedError };
    return await response.json();
  } catch {
    return { error: unexpectedError };
  }
}

function Question({ text, ref }: { text: string; ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      className="max-w-[80%] scroll-mt-6 self-end rounded-2xl rounded-br-sm bg-muted px-4 py-2.5 break-words whitespace-pre-line"
    >
      {text}
    </div>
  );
}

// `onAnswered` gets the thread with only the new question and its reply as messages.
export function Chat({
  messages,
  endpoint,
  documentIds,
  onAnswered,
  filter,
  children,
}: {
  messages: Message[];
  endpoint: string;
  documentIds?: string[];
  onAnswered: (turn: Thread) => void;
  filter?: ReactNode;
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Every question shares this ref, so it holds the one that appeared last.
  const newestQuestion = useRef<HTMLDivElement>(null);

  useEffect(() => {
    newestQuestion.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pendingQuestion]);

  async function ask() {
    const question = draft.trim();
    if (!question || pendingQuestion) return;
    setDraft("");
    setError(null);
    setPendingQuestion(question);
    const { turn, error } = await postQuestion(endpoint, question, documentIds);
    if (!turn) {
      setError(error ?? unexpectedError);
      setDraft(question);
      setPendingQuestion(null);
      return;
    }
    // One transition, so the question stays on screen until its reply replaces it.
    startTransition(() => {
      onAnswered(turn);
      setPendingQuestion(null);
    });
  }

  return (
    <div className="flex flex-1 flex-col gap-8">
      {messages.length === 0 && !pendingQuestion && children}
      {messages.map((message) =>
        message.role === "user" ? (
          <Question key={message.id} text={message.text} ref={newestQuestion} />
        ) : (
          <Reply key={message.id} message={message} />
        ),
      )}
      {pendingQuestion && (
        <>
          <Question text={pendingQuestion} ref={newestQuestion} />
          <p role="status" className="animate-pulse text-muted-foreground">
            Searching your documents…
          </p>
        </>
      )}

      <form
        className="sticky bottom-0 -mx-2 mt-auto flex flex-col gap-3 bg-card px-2 pt-3 pb-4 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-linear-to-t before:from-card before:to-transparent sm:pb-6"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {filter}
        <div className="flex items-end gap-2">
          <Textarea
            aria-label="Question"
            placeholder="Ask a question about your documents"
            className="max-h-48"
            maxLength={2000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void ask();
              }
            }}
          />
          <Button
            type="submit"
            size="lg"
            disabled={!draft.trim() || Boolean(pendingQuestion)}
          >
            Ask
          </Button>
        </div>
      </form>
    </div>
  );
}
