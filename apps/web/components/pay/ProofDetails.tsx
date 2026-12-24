import { ChevronDown } from "lucide-react";
import { FactList, type FactRow } from "../surface/FactList";

export function ProofDetails({
  rows,
  title = "Payment and verification details",
  summary = "Hashes, ids and technical facts",
}: {
  rows: FactRow[];
  title?: string;
  summary?: string;
}) {
  if (rows.length === 0) return null;

  return (
    <details className="group mt-3 border-y border-border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold">{title}</span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {summary}
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="pb-4">
        <FactList rows={rows} />
      </div>
    </details>
  );
}
