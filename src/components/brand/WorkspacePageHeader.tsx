import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export default function WorkspacePageHeader({ title, description, context, actions, className }: {
  title: string;
  description?: string;
  context?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("workspace-page-header", className)}>
      <div className="min-w-0">
        {context && <div className="mb-3 text-sm font-medium text-muted-foreground">{context}</div>}
        <h1 className="break-words text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
