import { Suspense } from "react";
import { ThreadSidebar } from "@/components/thread-sidebar";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-page flex-1 flex-col px-3 pb-3 sm:px-6 sm:pb-6">
      {/* Not overflow-hidden, which stops the sidebar and question form from sticking. */}
      <div className="flex flex-1 flex-col overflow-clip rounded-2xl border bg-card shadow-window md:flex-row">
        <aside className="border-b border-sidebar-border bg-sidebar text-sidebar-foreground md:w-68 md:shrink-0 md:border-r md:border-b-0">
          <div className="max-h-60 overflow-y-auto p-4 md:sticky md:top-0 md:max-h-svh">
            <Suspense>
              <ThreadSidebar />
            </Suspense>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
