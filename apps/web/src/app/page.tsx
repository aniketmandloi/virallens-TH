import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            <h1>Chat with your documents</h1>
          </CardTitle>
          <CardDescription>
            Ask a question and see the page each answer came from.
          </CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}
