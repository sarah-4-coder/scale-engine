import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Contact, ReceiptText, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

type Subscriber = { account_id: string; account_name: string; agency: boolean; verified_at: string; access_until: string; fee_rupees: number; test_payment_id: string };
type Creator = { id: string; full_name: string; instagram_handle: string | null; listed: boolean; has_email: boolean; has_phone: boolean };
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export function BusinessContactListing() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [selected, setSelected] = useState<Creator | null>(null);
  const creators = useQuery({
    queryKey: ["admin-discovery-creators", user?.id, term],
    enabled: !!user && term.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_find_discovery_creators", { search_term: term });
      if (error) throw error;
      return data as unknown as Creator[];
    },
  });
  const save = useMutation({
    mutationFn: async ({ creator, form }: { creator: string; form: FormData }) => {
      if (!String(form.get("email") ?? "").trim() && !String(form.get("phone") ?? "").trim()) {
        throw new Error("Enter a business email or phone.");
      }
      const { error } = await supabase.rpc("admin_add_discovery_business_contact", {
        creator, email: String(form.get("email") ?? ""), phone: String(form.get("phone") ?? ""),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setSelected(null);
      await client.invalidateQueries({ queryKey: ["admin-discovery-creators"] });
      toast.success("Business contact listed. Test checkout is available in Discovery.");
    },
  });
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Contact className="size-5 text-primary" /> Manage Discovery contacts</h2>
        <p className="mt-1 text-sm text-muted-foreground">List a confirmed business email or phone so buyers can unlock it after verified test checkout.</p>
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        setSelected(null);
        setTerm(search.trim());
      }}>
        <label className="grid flex-1 gap-1.5 text-sm font-medium">Creator name or Instagram handle
          <Input required minLength={2} maxLength={100} value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <Button variant="outline" type="submit"><Search className="mr-2 size-4" /> Search</Button>
      </form>
      {term && (creators.isPending ? <p role="status" className="text-sm text-muted-foreground">Finding creators…</p>
        : creators.isError ? <p role="alert" className="text-sm text-destructive">Couldn’t load creators.</p>
        : !creators.data.length ? <p className="text-sm text-muted-foreground">No public Discovery profiles match.</p>
        : <ul className="divide-y rounded-xl border px-3">
          {creators.data.map(creator => (
            <li key={creator.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0"><p className="break-words text-sm font-medium">{creator.full_name}</p>
                <p className="text-xs text-muted-foreground">{creator.instagram_handle ? "@" + creator.instagram_handle : "No handle"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{creator.listed ? [creator.has_email && "Email", creator.has_phone && "Phone"].filter(Boolean).join(" + ") : "No listed contact"}</Badge>
                <Button variant="outline" size="sm" onClick={() => { save.reset(); setSelected(creator); }}>List business contact</Button>
              </div>
            </li>
          ))}
        </ul>)}
      {selected && <form key={selected.id} className="space-y-3 rounded-xl border border-primary/25 p-4" onSubmit={event => {
        event.preventDefault();
        save.mutate({ creator: selected.id, form: new FormData(event.currentTarget) });
      }}>
        <h3 className="font-semibold">{selected.full_name}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">Business email<Input type="email" name="email" maxLength={254} /></label>
          <label className="grid gap-1.5 text-sm font-medium">Business phone<Input type="tel" name="phone" placeholder="+919876543210" maxLength={24} /></label>
        </div>
        <p className="text-xs text-muted-foreground">Leave either field blank to keep its current value.</p>
        {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={save.isPending}>Save business contact</Button>
          <Button type="button" variant="ghost" onClick={() => setSelected(null)} disabled={save.isPending}>Cancel</Button></div>
      </form>}
    </section>
  );
}

export function InfluencerPurchases() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["admin-discovery-subscribers", user?.id],
    enabled: !!user,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_read_discovery_subscribers", {});
      if (error) throw error;
      return data as unknown as Subscriber[];
    },
  });
  const rows = query.data ?? [];
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold"><ReceiptText className="size-5 text-primary" /> Discovery subscribers</h2>
          <p className="mt-1 text-sm text-muted-foreground">Brands and agencies with a verified subscription purchase · Test Mode · IST</p></div>
        <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh</Button>
      </div>
      {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading subscribers…</p>
        : query.isError ? <p role="alert" className="text-sm text-destructive">Couldn’t load Discovery subscribers.</p>
        : rows.length ? <Table>
          <TableHeader><TableRow><TableHead>Subscriber</TableHead><TableHead>Plan</TableHead><TableHead>Access until</TableHead><TableHead>Status</TableHead><TableHead>Test reference</TableHead></TableRow></TableHeader>
          <TableBody>{rows.map(row => <TableRow key={row.account_id}>
            <TableCell><div className="font-medium">{row.account_name}</div><div className="text-xs text-muted-foreground">{row.agency ? "Agency" : "Direct brand"}</div></TableCell>
            <TableCell className="whitespace-nowrap font-medium">₹{row.fee_rupees.toLocaleString("en-IN")}/month</TableCell>
            <TableCell className="whitespace-nowrap text-xs">{date.format(new Date(row.access_until))}</TableCell>
            <TableCell><Badge variant="outline">{new Date(row.access_until).getTime() > Date.now() ? "Active" : "Expired"}</Badge></TableCell>
            <TableCell className="text-xs">{row.test_payment_id}</TableCell>
          </TableRow>)}</TableBody>
        </Table> : <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No verified Discovery subscriptions yet.</p>}
    </section>
  );
}