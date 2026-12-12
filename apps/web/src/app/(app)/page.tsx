import { NewChat } from "@/components/new-chat";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 pt-6">
      <NewChat />
    </main>
  );
}
