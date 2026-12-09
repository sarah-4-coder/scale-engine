import { useQuery } from "@tanstack/react-query";
import { Instagram, MapPin, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

type Quote = { available: boolean; unlocked?: boolean; email?: string; phone?: string };

export function CreatorContactDialog({ workspace, creator, onManagePlan }: {
  workspace: string;
  creator: {
    id: string; full_name: string; instagram_handle: string; followers_count: number | null;
    city: string | null; state: string | null; bio: string | null; niches: string[] | null; profile_image_url: string | null;
  };
  onManagePlan: () => void;
}) {
  const { user } = useAuth();
  const handle = creator.instagram_handle?.replace(/^@/, "");
  const instagramUrl = handle && /^[a-zd_.]+$/i.test(handle) ? "https://www.instagram.com/" + handle + "/" : null;
  const location = [creator.city, creator.state].filter(Boolean).join(", ");
  const quote = useQuery({
    queryKey: ["creator-contact-quote", user?.id, workspace, creator.id],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_discovery_contact_quote", { workspace, creator: creator.id });
      if (error) throw error;
      return data as Quote;
    },
  });
  return (
    <DialogContent className="max-h-[85dvh] space-y-2 overflow-auto sm:max-w-xl">
      <DialogHeader>
        <div className="flex items-center gap-4 pr-6 text-left">
          <Avatar className="size-16 shrink-0 border">
            {creator.profile_image_url && <AvatarImage src={creator.profile_image_url} alt="" className="object-cover" />}
            <AvatarFallback>{creator.full_name.trim().slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <DialogTitle className="break-words text-xl">{creator.full_name}</DialogTitle>
            <DialogDescription className="mt-1">{handle ? "@" + handle : "Influencer Discovery profile"}</DialogDescription>
          </div>
        </div>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/20 p-3 text-sm">
        <div><p className="flex items-center gap-2 text-muted-foreground"><Users className="size-4" /> Followers</p>
          <p className="mt-1 font-semibold">{creator.followers_count?.toLocaleString("en-IN") ?? "Unreported"}</p></div>
        <div><p className="flex items-center gap-2 text-muted-foreground"><MapPin className="size-4" /> Location</p>
          <p className="mt-1 break-words font-semibold">{location || "Unlisted"}</p></div>
      </div>
      {creator.bio && <section><h3 className="text-sm font-semibold">About</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{creator.bio}</p></section>}
      {!!creator.niches?.length && <div className="flex flex-wrap gap-1.5" aria-label="Niches">
        {creator.niches.map(niche => <Badge key={niche} variant="secondary">{niche}</Badge>)}
      </div>}
      {instagramUrl && <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline">
        <Instagram className="size-4" /> Open Instagram profile
      </a>}
      <section aria-label="Business contacts" className="space-y-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Business contacts</h3>
      {quote.isFetching && !quote.data ? <p role="status" className="text-sm">Checking availability…</p>
        : quote.isError ? <Button variant="outline" onClick={() => void quote.refetch()}>Retry contact lookup</Button>
        : !quote.data?.available ? <p className="rounded-xl border bg-muted/30 p-4 text-sm">This creator has no business contact details listed in Discovery.</p>
        : quote.data.unlocked ? (
          <dl className="grid gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
            {quote.data.email && <div><dt className="text-muted-foreground">Business email</dt><dd className="break-all font-medium">{quote.data.email}</dd></div>}
            {quote.data.phone && <div><dt className="text-muted-foreground">Business phone</dt><dd className="font-medium">{quote.data.phone}</dd></div>}
          </dl>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Subscribe for ₹799 per month to view this contact and all other listed business contacts.</p>
            <Button onClick={onManagePlan}>View Discovery plan</Button>
          </div>
        )}
      </section>
    </DialogContent>
  );
}
