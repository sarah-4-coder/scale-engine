import { Button } from "@/components/ui/button";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { useLeads, MediaKitLead } from "@/hooks/useLeads";
import { useSearchParams } from "react-router-dom";
import { useInfluencerProfile } from "@/hooks/useCampaigns";
import {
  Inbox,
  Briefcase,
  Mail,
  DollarSign,
  Clock,
  CheckCircle2,
  XCircle,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const STATUS_CONFIG = {
  pending: { label: "Pending", tone: "warning" },
  responded: { label: "Responded", tone: "info" },
  closed: { label: "Closed", tone: "" },
  rejected: { label: "Rejected", tone: "danger" },
};

function LeadCard({ lead, onUpdate, focused }: {
  lead: MediaKitLead;
  focused: boolean;
  onUpdate: (id: string, status: "responded" | "closed" | "rejected") => Promise<void>;
}) {
  const status = STATUS_CONFIG[lead.status];
  const [expanded, setExpanded] = useState(focused);
  const [updating, setUpdating] = useState(false);

  async function update(value: "responded" | "closed" | "rejected") {
    if (updating) return;
    setUpdating(true);
    try { await onUpdate(lead.id, value); }
    finally { setUpdating(false); }
  }

  return <motion.article id={"lead-" + lead.id} layout className="studio-panel studio-lead-card"
    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
    <header className="studio-card-heading">
      <h3>{lead.brand_name}</h3>
      <span className="studio-chip" data-tone={status.tone}>{status.label}</span>
    </header>
    <p className="studio-muted">{formatDistanceToNow(new Date(lead.created_at), { addSuffix: true })} · {lead.campaign_type}</p>
    {lead.brief && <div className="studio-lead-brief">
      <blockquote className={expanded ? "" : "line-clamp-3"}>“{lead.brief}”</blockquote>
      {lead.brief.length > 110 && <button className="studio-muted underline" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? "Show less" : "Read more"}</button>}
    </div>}
    <dl className="studio-dialog-facts mt-3">
      <div><dt>Budget</dt><dd>{lead.budget_range || "—"}</dd></div>
      <div><dt>Contact</dt><dd><a className="underline" href={"mailto:" + lead.contact_email}>{lead.contact_email}</a></dd></div>
    </dl>
    {lead.status === "pending" && <div className="studio-lead-actions">
      <Button className="studio-button flex-1" disabled={updating} onClick={() => void update("responded")}>Respond</Button>
      <Button className="studio-ghost" variant="secondary" disabled={updating} onClick={() => void update("rejected")}>Reject</Button>
    </div>}
    {lead.status === "responded" && <Button className="studio-ghost mt-3 w-full" variant="secondary" disabled={updating} onClick={() => void update("closed")}>Mark as closed</Button>}
  </motion.article>;
}
const Leads = () => {
  const { user } = useAuth();
  const { theme, themeKey } = useInfluencerTheme();
  const { data: profile } = useInfluencerProfile(user?.id || "");
  const influencerId = profile?.id ?? null;
  const [params] = useSearchParams();
  const focusedLeadId = params.get("lead");
  const { leads, loading, error, updateStatus, refetch } = useLeads(influencerId);

  const [filter, setFilter] = useState<"all" | "pending" | "responded" | "closed" | "rejected">("all");

  const filtered = filter === "all" ? leads : leads.filter(l => l.status === filter);
  useEffect(() => {
    if (!focusedLeadId || !leads.some(lead => lead.id === focusedLeadId)) return;
    setFilter("all");
    const frame = requestAnimationFrame(() => document.getElementById("lead-" + focusedLeadId)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [focusedLeadId, leads]);

  return (
    <div
      className="min-h-screen relative overflow-hidden creator-bottom-space md:pb-0 transition-colors duration-500"
      style={{ background: theme.background }}
    >

      <main className="creator-page relative z-10 px-4 md:px-8 pt-4 pb-5 md:py-12 max-w-4xl mx-auto">
        <div className="studio-leads-toolbar">
          <div className="studio-segments studio-lead-filter" aria-label="Filter leads">
            {(["all", "pending", "responded", "closed", "rejected"] as const).map(value => (
              <button key={value} type="button" className="studio-segment-button capitalize" aria-pressed={filter === value}
                onClick={() => setFilter(value)}>{value}</button>
            ))}
          </div>
          {error && <button type="button" onClick={refetch} className="studio-icon-button" aria-label="Refresh leads"><RefreshCw size={16} /></button>}
        </div>
        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-blue-600" />
          </div>
        )}

        {/* Empty state */}
        {!loading && filtered.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-xl sm:rounded-3xl border p-5 md:p-7 text-center ${
              themeKey === "dark" ? "bg-white/3 border-white/8" : "bg-white border-slate-100"
            }`}
          >
            <Inbox className="studio-control-icon mx-auto mb-4 h-12 w-12" />
            <p className={`font-semibold text-lg ${theme.text}`}>
              {filter === "all" ? "No leads yet" : `No ${filter} leads`}
            </p>
            <p className={`text-sm mt-2 ${theme.muted}`}>
              Share your media kit to start receiving brand inquiries.
            </p>
          </motion.div>
        )}

        {/* Lead cards */}
        <AnimatePresence>
          <div className="space-y-4">
            {filtered.map(lead => (
              <LeadCard
                key={lead.id + (focusedLeadId === lead.id ? ":focused" : "")}
                lead={lead}
                focused={focusedLeadId === lead.id}
                onUpdate={updateStatus}
              />
            ))}
          </div>
        </AnimatePresence>
      </main>
    </div>
  );
};

export default Leads;
