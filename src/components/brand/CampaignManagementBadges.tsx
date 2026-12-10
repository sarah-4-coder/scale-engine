import { Badge } from "@/components/ui/badge";

export function CampaignManagementBadges({ managed, handover }: { managed?: boolean | null; handover?: string | null }) {
  return <>
    {managed && <Badge variant="outline" className="border-primary/30 text-primary">Dotfluence managed</Badge>}
    {handover === "accepted" && <Badge variant="outline">Handed over</Badge>}
    {handover === "pending" && <Badge variant="outline">Handover pending</Badge>}
  </>;
}
