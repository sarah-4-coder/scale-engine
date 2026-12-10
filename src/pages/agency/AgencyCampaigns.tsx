import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, Building2 } from "lucide-react";
import BrandNavbar from "@/components/BrandNavbar";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";
import { CampaignManagementBadges } from "@/components/brand/CampaignManagementBadges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export default function AgencyCampaigns() {
  const { user } = useAuth();
  const { brands, isLoading, error, fetchWorkspaces, setActiveBrandId } = useWorkspace();
  const [client, setClient] = useState("");
  const [search, setSearch] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const ids = brands.map(brand => brand.id).sort();
  const campaigns = useQuery({
    queryKey: ["workspace-campaigns", "agency-portfolio", user?.id, ids, includeArchived],
    enabled: !!user && !isLoading && !error && ids.length > 0,
    queryFn: async ({ signal }) => {
      const rows = [];
      for (let offset = 0; ; offset += 100) {
        const query = supabase.from("campaigns").select("id,brand_id,name,status,managed_by_dotfluence,transfer_request_status")
          .in("brand_id", ids).order("created_at", { ascending: false }).order("id").range(offset, offset + 99);
        if (!includeArchived) query.or("status.is.null,status.neq.archived");
        const { data, error } = await query.abortSignal(signal);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 100) return rows;
      }
    },
  });
  const term = search.trim().toLowerCase();
  const groups = brands.filter(brand => !client || brand.id === client).map(brand => ({
    brand,
    rows: (campaigns.data ?? []).filter(row => row.brand_id === brand.id && (!term ||
      row.name.toLowerCase().includes(term) || (brand.company_name ?? "").toLowerCase().includes(term))),
  })).filter(group => !term || group.rows.length > 0);

  return <div className="min-h-screen bg-background">
    <BrandNavbar agencyView />
    <main className="workspace-page space-y-5">
      <WorkspacePageHeader context="Agency workspace" title="Campaign portfolio"
        description="Browse campaigns across your clients and open the right workspace to manage each one." />
      {isLoading || campaigns.isFetching && !campaigns.data ? <p role="status">Loading client campaigns…</p>
        : error || campaigns.isError ? <Button variant="outline" onClick={() => void (error ? fetchWorkspaces() : campaigns.refetch())}>Retry loading campaigns</Button>
        : !brands.length ? <Button asChild><Link to="/company/profile-setup?mode=new">Add a client workspace</Link></Button>
        : <>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
            <label className="min-w-0 flex-1 basis-48 space-y-1 text-sm">Search campaigns<Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Campaign or client name" /></label>
            <label className="grid min-w-0 flex-1 basis-40 gap-1 text-sm">Client workspace
              <select className="h-10 rounded-md border bg-background px-2" value={client} onChange={e => setClient(e.target.value)}>
                <option value="">All clients</option>
                {brands.map(brand => <option key={brand.id} value={brand.id}>{brand.company_name}</option>)}
              </select>
            </label>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={includeArchived} onChange={e => setIncludeArchived(e.target.checked)} /> Include archived</label>
          </div>
          {groups.length === 0 && <p className="text-sm text-muted-foreground">No campaigns match your search.</p>}
          {groups.map(({ brand, rows }) => <section key={brand.id} className="overflow-hidden rounded-xl border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <h2 className="flex items-center gap-2 font-semibold"><Building2 className="size-4 text-primary" />{brand.company_name}</h2>
              <Link onClick={() => setActiveBrandId(brand.id)} to="/company/campaigns" className="flex items-center gap-1 text-sm text-primary hover:underline">Open workspace <ArrowUpRight className="size-4" /></Link>
            </header>
            {rows.length ? <ul className="divide-y">{rows.map(row => <li key={row.id}>
              <Link onClick={() => setActiveBrandId(brand.id)} to={`/company/campaigns/${row.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0 break-words text-sm font-medium">{row.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-xs capitalize text-muted-foreground">
                  <CampaignManagementBadges managed={row.managed_by_dotfluence} handover={row.transfer_request_status} />{row.status ?? "draft"}<ArrowUpRight className="size-4" />
                </span>
              </Link>
            </li>)}</ul> : <p className="px-4 py-3 text-sm text-muted-foreground">No campaigns in this view.</p>}
          </section>)}
        </>}
    </main>
  </div>;
}
