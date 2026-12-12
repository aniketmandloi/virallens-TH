import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Document = { id: string; name: string };

export function DocumentFilter({
  documents,
  chosenIds,
  onChange,
}: {
  documents: Document[];
  chosenIds: string[];
  onChange: (chosenIds: string[]) => void;
}) {
  const isUnavailable = chosenIds.some(
    (chosenId) => !documents.some(({ id }) => id === chosenId),
  );
  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="mb-2 text-muted-foreground">
        {chosenIds.length === 0
          ? "Searching all documents. Choose some to limit the search."
          : "Searching only the chosen documents."}
      </legend>
      {isUnavailable && (
        <p role="alert" className="flex flex-wrap items-center gap-2">
          A chosen document is not ready or was deleted.
          <Button variant="outline" size="xs" onClick={() => onChange([])}>
            Search all documents
          </Button>
        </p>
      )}
      <div className="-m-1 flex max-h-24 flex-wrap gap-2 overflow-y-auto p-1">
        {documents.map(({ id, name }) => {
          const isChosen = chosenIds.includes(id);
          return (
            <Button
              key={id}
              size="sm"
              variant="outline"
              aria-pressed={isChosen}
              title={name}
              className="max-w-60 aria-pressed:border-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onClick={() =>
                onChange(
                  isChosen
                    ? chosenIds.filter((chosenId) => chosenId !== id)
                    : [...chosenIds, id],
                )
              }
            >
              <span className="truncate">{name}</span>
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SavedDocumentFilter({
  documents,
  chosenIds,
}: {
  documents: Document[];
  chosenIds: string[];
}) {
  const chosen = documents.filter(({ id }) => chosenIds.includes(id));
  const deletedCount = chosenIds.length - chosen.length;
  return (
    <div className="flex max-h-24 flex-wrap items-center gap-2 overflow-y-auto text-sm">
      <span className="text-muted-foreground">Searching only</span>
      {chosen.map(({ id, name }) => (
        <Badge key={id} variant="accent" title={name} className="max-w-60">
          <span className="truncate">{name}</span>
        </Badge>
      ))}
      {deletedCount > 0 && (
        <Badge variant="outline">
          {deletedCount === 1
            ? "1 deleted document"
            : `${deletedCount} deleted documents`}
        </Badge>
      )}
    </div>
  );
}
