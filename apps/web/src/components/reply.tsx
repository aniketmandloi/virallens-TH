import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export type Citation = {
  marker: number;
  chunkId: string;
  documentId: string;
  versionId: string;
  version: number;
  replacedBy: number | null;
  documentName: string;
  mimeType: string;
  pageIndex: number | null;
  pageLabel: string | null;
  heading: string | null;
  snippet: string;
  text: string;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  status: "answer" | "refusal" | "removed" | null;
  citations: Citation[];
};

function describePage({ pageIndex, pageLabel }: Citation) {
  if (!pageIndex) return null;
  return pageLabel && pageLabel !== String(pageIndex)
    ? `Page ${pageIndex} (printed as ${pageLabel})`
    : `Page ${pageIndex}`;
}

const cardStyle =
  "flex scroll-my-40 flex-col gap-2 rounded-xl border bg-card p-4 text-left text-sm transition-colors outline-none hover:bg-muted/50 focus:border-ring focus:ring-1 focus:ring-ring";

// A current PDF opens at the cited page. Other citations open the saved text.
export function SourceCard({
  citation,
  id,
  isCited,
}: {
  citation: Citation;
  id: string;
  isCited: boolean;
}) {
  const origin = [`Version ${citation.version}`, describePage(citation)]
    .filter(Boolean)
    .join(" · ");
  const summary = (
    <>
      <span className="flex items-start gap-2">
        {isCited && <Badge variant="accent">{citation.marker}</Badge>}
        <span className="font-semibold break-all">{citation.documentName}</span>
      </span>
      <span className="text-xs text-muted-foreground">{origin}</span>
      {citation.replacedBy && (
        <span className="text-xs font-medium">
          From version {citation.version}, since replaced by version{" "}
          {citation.replacedBy}. Ask again for a current answer.
        </span>
      )}
      {citation.pageIndex !== null && citation.heading && (
        <span className="line-clamp-2 text-xs font-medium break-words">
          {citation.heading}
        </span>
      )}
      <span className="line-clamp-6 break-words whitespace-pre-line text-muted-foreground">
        {citation.snippet}
      </span>
    </>
  );

  if (
    citation.mimeType === "application/pdf" &&
    citation.pageIndex &&
    citation.replacedBy === null
  ) {
    return (
      <a
        id={id}
        href={`/api/documents/${citation.documentId}/versions/${citation.versionId}/file#page=${citation.pageIndex}`}
        target="_blank"
        rel="noreferrer"
        className={cardStyle}
      >
        {summary}
      </a>
    );
  }
  return (
    <Sheet>
      <SheetTrigger id={id} className={cardStyle}>
        {summary}
      </SheetTrigger>
      <SheetContent>
        <SheetHeader className="pr-24">
          <SheetTitle className="break-all">{citation.documentName}</SheetTitle>
          <SheetDescription>{origin}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-2 overflow-y-auto px-6 pb-8 text-base leading-[1.7]">
          {citation.heading && (
            <p className="font-semibold">{citation.heading}</p>
          )}
          <p className="break-words whitespace-pre-wrap">{citation.text}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// Shows each [n] as a button that moves to the source card it names.
export function CitedText({
  text,
  toCardId,
}: {
  text: string;
  toCardId: (marker: string) => string;
}) {
  return text.split(/\[(\d+)\]/).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <button
        key={index}
        type="button"
        aria-label={`Source ${part}`}
        className="mx-0.5 cursor-pointer rounded-sm bg-accent px-1.5 text-xs font-semibold text-accent-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
        onClick={() => {
          const card = document.getElementById(toCardId(part));
          card?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          card?.focus({ preventScroll: true });
        }}
      >
        {part}
      </button>
    ),
  );
}

export function Reply({ message }: { message: Message }) {
  const { id, text, status, citations } = message;
  const isAnswer = status === "answer";
  const toCardId = (marker: number | string) => `${id}-source-${marker}`;

  return (
    <div className="flex flex-col gap-6">
      {isAnswer ? (
        <p className="leading-[1.7] break-words whitespace-pre-line">
          <CitedText text={text} toCardId={toCardId} />
        </p>
      ) : (
        <p className="rounded-xl border border-dashed bg-muted/50 p-4 font-medium">
          {status === "removed"
            ? "This answer was removed because its source was deleted."
            : text}
        </p>
      )}
      {status !== "removed" && citations.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {isAnswer
              ? "Sources"
              : "Closest passages we checked. These are not an answer."}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {citations.map((citation) => (
              <SourceCard
                key={citation.chunkId}
                id={toCardId(citation.marker)}
                citation={citation}
                isCited={isAnswer}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
