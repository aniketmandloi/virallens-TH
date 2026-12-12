import { Suspense } from "react";
import { ThreadSidebar } from "@/components/thread-sidebar";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="max-h-60 overflow-y-auto border-b p-4 md:sticky md:top-0 md:max-h-svh md:w-64 md:shrink-0 md:self-start md:border-b-0">
        <Suspense>
          <ThreadSidebar />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col md:border-l">{children}</div>
    </div>
  );
}
