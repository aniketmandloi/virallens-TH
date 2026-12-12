import type { Metadata } from "next";
import { DocumentLibrary } from "@/components/document-library";

export const metadata: Metadata = { title: "Documents" };

export default function Documents() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6">
      <DocumentLibrary />
    </main>
  );
}
