import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const NOTE_LIMIT = 500;

export interface ModerationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: "default" | "destructive";
  noteLabel?: string;
  notePlaceholder?: string;
  noteRequired?: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}

/**
 * One decision dialog for all three restaurant queues — publish a photo,
 * approve a review, publish an owner reply. Keeping it shared guarantees the
 * note cap, focus handling and pending state behave the same everywhere.
 */
export function ModerationDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmVariant = "default",
  noteLabel = "Admin note (optional)",
  notePlaceholder = "Record why this decision was made.",
  noteRequired = false,
  loading = false,
  onClose,
  onConfirm,
}: ModerationDialogProps) {
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  // Reset the note whenever a fresh target opens the dialog. Adjusting state
  // during render is the recommended pattern here — an effect would flash the
  // previous note for one frame and cascade an extra render.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setNote("");
      setTouched(false);
    }
  }

  const missingRequiredNote = noteRequired && note.trim().length === 0;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="moderation-note">
            {noteRequired ? `${noteLabel.replace(/\s*\(optional\)$/i, "")} (required)` : noteLabel}
          </Label>
          <Textarea
            id="moderation-note"
            value={note}
            maxLength={NOTE_LIMIT}
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => setTouched(true)}
            placeholder={notePlaceholder}
            aria-invalid={touched && missingRequiredNote}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-status-rejected-text">
              {touched && missingRequiredNote ? "Add a short reason before continuing." : ""}
            </p>
            <p className="text-right text-[11px] text-text-tertiary tnum">
              {note.length}/{NOTE_LIMIT}
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={confirmVariant}
            disabled={loading || (touched && missingRequiredNote)}
            onClick={() => {
              setTouched(true);
              if (missingRequiredNote) return;
              onConfirm(note.trim());
            }}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
