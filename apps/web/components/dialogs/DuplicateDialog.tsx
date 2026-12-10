import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

type DuplicateDialogProps = {
  filename: string | null;
  currentVersion: number | null;
  onChoose: (choice: "version" | "separate" | "cancel") => void;
};

export function DuplicateDialog({ filename, currentVersion, onChoose }: DuplicateDialogProps) {
  const version = currentVersion ?? 1;
  return (
    <Dialog
      open={filename !== null}
      onClose={() => onChoose("cancel")}
      title="This document already exists"
      footer={
        <>
          <Button variant="ghost" onClick={() => onChoose("cancel")}>
            Cancel
          </Button>
          <Button onClick={() => onChoose("separate")}>Keep both</Button>
          <Button variant="primary" onClick={() => onChoose("version")}>
            Upload as new version
          </Button>
        </>
      }
    >
      <p>
        A document named <span className="font-medium text-zinc-900">{filename}</span> already exists.
      </p>
      <ul className="mt-3 space-y-2">
        <li>
          <span className="font-medium text-zinc-900">Upload as a new version</span> replaces v{version} for all
          answers once it finishes processing. Until then, v{version} keeps answering.
        </li>
        <li>
          <span className="font-medium text-zinc-900">Keep both</span> adds it as a separate document.
        </li>
      </ul>
    </Dialog>
  );
}
