import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

export function FinanceLinks({ items }: {
  items: { title: string; description: string; href: string; icon: LucideIcon }[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(({ title, description, href, icon: Icon }) => (
        <Link key={href} to={href}
          className="group flex flex-col gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <div className="flex items-center justify-between">
            <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Icon className="size-5" /></span>
            <ArrowUpRight aria-hidden="true" className="size-4 text-muted-foreground group-hover:text-primary" />
          </div>
          <div>
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
