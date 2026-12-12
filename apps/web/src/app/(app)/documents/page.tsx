import type { Metadata } from "next";
import { DocumentLibrary } from "@/components/document-library";

export const metadata: Metadata = { title: "Documents" };

export default function Documents() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-8 px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
      <DocumentLibrary />
    </main>
  );
}
