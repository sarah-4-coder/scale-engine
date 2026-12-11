import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import "./CreatorStudio.css";

export function StudioDialog({ open, onOpenChange, title, description, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="studio-dialog-overlay" />
      <Dialog.Content className="studio-dialog" {...(!description ? { "aria-describedby": undefined } : {})}>
        <header className="studio-dialog-heading">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Close className="studio-icon-button" aria-label="Close"><X size={20} aria-hidden="true" /></Dialog.Close>
        </header>
        {description && <Dialog.Description className="studio-muted studio-dialog-description">{description}</Dialog.Description>}
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
