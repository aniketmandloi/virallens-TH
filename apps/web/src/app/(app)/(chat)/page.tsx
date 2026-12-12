import { Suspense } from "react";
import { NewChat } from "@/components/new-chat";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-6 sm:px-8 sm:pt-10">
      <Suspense>
        {searchParams.then(({ document }) => {
          const documentId =
            typeof document === "string" ? document : undefined;
          return (
            <NewChat key={documentId} preselectedDocumentId={documentId} />
          );
        })}
      </Suspense>
    </main>
  );
}
