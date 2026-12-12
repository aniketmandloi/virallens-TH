import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export function SameNameDialog({
  name,
  onNewVersion,
  onSeparateDocument,
  onCancel,
}: {
  name: string;
  onNewVersion: () => void;
  onSeparateDocument: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog open onOpenChange={onCancel}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">
            Is this a new version of {name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            A new version replaces the old one as soon as it is ready. New
            answers then come only from the new version.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="outline" onClick={onSeparateDocument}>
            Separate document
          </Button>
          <Button onClick={onNewVersion}>New version</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
