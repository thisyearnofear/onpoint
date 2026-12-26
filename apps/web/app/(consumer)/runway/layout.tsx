import { BreakTheFeedBadge } from "@/components/runway/BreakTheFeedBadge";

export default function RunwayLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      {/* Mindcase Break the Feed contest badge — counts verified users on the
          main-action surfaces (/runway, /runway/play, /runway/r/[roundId]).
          Renders nothing until the entry key is configured. */}
      <BreakTheFeedBadge />
    </>
  );
}
