"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Thread } from "@/components/chat";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";

type ThreadSummary = Pick<Thread, "id" | "title">;

async function fetchThreads() {
  const response = await fetch("/api/threads").catch(() => null);
  if (!response?.ok) return null;
  const { threads }: { threads: ThreadSummary[] } = await response.json();
  return threads;
}

function DeleteThread({
  thread,
  onDeleted,
}: {
  thread: ThreadSummary;
  onDeleted: () => void;
}) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function deleteThread() {
    setIsDeleting(true);
    setHasFailed(false);
    const response = await fetch(`/api/threads/${thread.id}`, {
      method: "DELETE",
    }).catch(() => null);
    // A chat that is already gone was deleted in another tab.
    if (response?.ok || response?.status === 404) {
      onDeleted();
      return;
    }
    setHasFailed(true);
    setIsDeleting(false);
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Delete chat: ${thread.title}`}
            className="text-muted-foreground hover:bg-foreground/10"
          />
        }
      >
        ×
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
          <AlertDialogDescription className="line-clamp-4 break-words">
            This removes “{thread.title}” with all its questions and answers.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {hasFailed && (
          <p role="alert" className="text-sm text-destructive">
            Could not delete the chat. Try again.
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isDeleting}
            onClick={() => void deleteThread()}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ThreadSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  // The first answer in a new chat changes the path, which brings the new thread into the list.
  useEffect(() => {
    void fetchThreads().then((list) => {
      setLoadFailed(!list);
      if (list) setThreads(list);
    });
  }, [pathname]);

  return (
    <nav aria-label="Chats" className="flex flex-col gap-4 text-sm">
      <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
        New chat
      </Link>
      {loadFailed && (
        <p role="alert" className="text-destructive">
          Could not load your chats. Reload the page to try again.
        </p>
      )}
      {threads?.length === 0 && (
        <p className="text-muted-foreground">
          No chats yet. Your questions will be saved here.
        </p>
      )}
      {threads && threads.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {threads.map((thread) => {
            const href = `/threads/${thread.id}`;
            const isOpen = pathname === href;
            return (
              <li
                key={thread.id}
                className="flex items-center gap-1 rounded-md pr-1.5 transition-colors hover:bg-muted has-aria-[current=page]:bg-sidebar-accent has-aria-[current=page]:font-semibold has-aria-[current=page]:text-sidebar-accent-foreground"
              >
                <Link
                  href={href}
                  title={thread.title}
                  aria-current={isOpen ? "page" : undefined}
                  className="min-w-0 flex-1 truncate rounded-md px-3 py-2"
                >
                  {thread.title}
                </Link>
                <DeleteThread
                  thread={thread}
                  onDeleted={() => {
                    setThreads(threads.filter(({ id }) => id !== thread.id));
                    if (isOpen) router.replace("/");
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
