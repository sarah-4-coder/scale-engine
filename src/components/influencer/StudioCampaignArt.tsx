import type { CSSProperties, ReactNode } from "react";

const colors = [
  ["#ff6fb1", "#ffb36b"],
  ["#22d3ee", "#3b6bff"],
  ["#fbbf24", "#ef4444"],
  ["#34d399", "#0ea5e9"],
  ["#a78bfa", "#6366f1"],
  ["#fb7185", "#8b5cf6"],
  ["#f59e0b", "#b45309"],
  ["#c4b5fd", "#f0abfc"],
  ["#4ade80", "#14b8a6"],
  ["#38bdf8", "#818cf8"],
];

export default function StudioCampaignArt({ name, seed = name, children, size = "cover" }: { name: string; seed?: string; children?: ReactNode; size?: "cover" | "tile" | "thumbnail" }) {
  const index = Array.from(seed).reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % colors.length;
  const [start, end] = colors[index];
  return <div className={`studio-art studio-art--${size}`} style={{ "--art-start": start, "--art-end": end } as CSSProperties}>
    <span aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "D"}</span>
    {children && <div className="studio-art-tags">{children}</div>}
  </div>;
}
