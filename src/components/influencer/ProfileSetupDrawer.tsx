import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { markProfileCompleted } from "@/lib/profileStatus";
import { creatorProfileFields, missingCreatorProfileFields, type CreatorCompletionProfile } from "@/lib/creatorProfileCompletion";

type Profile = CreatorCompletionProfile & { id: string };

export default function ProfileSetupDrawer({ open, onOpenChange, profile, onProfileUpdate }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: Profile;
  onProfileUpdate: (saved: Partial<CreatorCompletionProfile>) => void;
}) {
  const client = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [fields, setFields] = useState<CreatorCompletionProfile>({});
  const [photo, setPhoto] = useState<File>();
  const missing = missingCreatorProfileFields(profile);
  const choices = useQuery({
    queryKey: ["profile-completion-niches"],
    enabled: open && missing.includes("niches"),
    queryFn: async () => {
      const { data, error } = await supabase.from("niches").select("name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!open) return;
    setFields(profile);
    setPhoto(undefined);
  }, [open, profile]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in again to save your profile.");
      const saved: Partial<CreatorCompletionProfile> = {};
      if (missing.includes("full_name")) saved.full_name = fields.full_name?.trim();
      if (missing.includes("phone_number")) {
        const phone = fields.phone_number?.trim().replace(/[\s()-]/g, "") ?? "";
        if (!/^\+?\d{8,15}$/.test(phone)) throw new Error("Enter a valid phone number.");
        saved.phone_number = phone;
      }
      if (missing.includes("instagram_handle")) {
        const handle = fields.instagram_handle?.trim().replace(/^@/, "").toLowerCase() ?? "";
        if (!/^[a-z0-9._]{1,30}$/.test(handle)) throw new Error("Enter a valid Instagram username.");
        saved.instagram_handle = handle;
      }
      if (missing.includes("niches")) saved.niches = fields.niches ?? [];
      if (missing.includes("profile_image_url") && photo) {
        if (!photo.type.startsWith("image/") || photo.size > 5 * 1024 * 1024) throw new Error("Choose an image no larger than 5 MB.");
        const extension = photo.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `profile-images/${user.id}_${crypto.randomUUID()}.${extension}`;
        const storage = supabase.storage.from("influencer-assets");
        const { error } = await storage.upload(path, photo);
        if (error) throw error;
        saved.profile_image_url = storage.getPublicUrl(path).data.publicUrl;
      }
      const remaining = missingCreatorProfileFields({ ...profile, ...saved });
      if (remaining.length) throw new Error("Complete " + remaining.map(field => creatorProfileFields[field].toLowerCase()).join(", ") + ".");
      const { error } = await supabase.from("influencer_profiles").update({
        ...saved,
        ...(saved.instagram_handle ? { instagram_profile_url: "https://instagram.com/" + saved.instagram_handle } : {}),
        profile_completed: true,
      }).eq("id", profile.id).eq("user_id", user.id).select("id").single();
      if (error) throw error;
      await markProfileCompleted(client, user.id);
      onProfileUpdate(saved);
      onOpenChange(false);
      toast.success("Profile complete.");
    } catch (error) {
      const message = typeof error === "object" && error && "message" in error ? String(error.message) : "Could not save your profile.";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return <Sheet open={open} onOpenChange={next => { if (!saving) onOpenChange(next); }}>
    <SheetContent className="creator-sheet w-full max-w-full overflow-y-auto bg-card sm:max-w-sm">
      <SheetHeader className="mb-4 text-left">
        <SheetTitle>Complete your profile</SheetTitle>
        <SheetDescription>Fill in the missing details below.</SheetDescription>
      </SheetHeader>
      <form className="space-y-3" onSubmit={save}>
        {missing.map(field => {
          if (field === "niches") return <fieldset key={field} className="space-y-2">
            <legend className="text-sm font-medium">Content niches</legend>
            {choices.isPending && <p role="status" className="text-sm text-muted-foreground">Loading niches…</p>}
            {choices.isError && <Button type="button" variant="outline" onClick={() => void choices.refetch()}>Retry niches</Button>}
            <div className="flex flex-wrap gap-1.5">{choices.data?.map(({ name }) => name && <Button type="button" key={name} size="sm"
              aria-pressed={fields.niches?.includes(name) ?? false} variant={fields.niches?.includes(name) ? "default" : "outline"}
              onClick={() => setFields(current => {
                const niches = current.niches ?? [];
                return { ...current, niches: niches.includes(name) ? niches.filter(niche => niche !== name) : [...niches, name] };
              })}>{name}</Button>)}</div>
          </fieldset>;
          return <div key={field} className="space-y-1">
            <Label htmlFor={"complete-" + field}>{creatorProfileFields[field]}</Label>
            {field === "profile_image_url"
              ? <Input id={"complete-" + field} required type="file" accept="image/*" onChange={event => setPhoto(event.target.files?.[0])} />
              : <Input id={"complete-" + field} required type={field === "phone_number" ? "tel" : "text"} value={fields[field] ?? ""}
                  onChange={event => setFields(current => ({ ...current, [field]: event.target.value }))} />}
          </div>;
        })}
        <Button className="w-full" disabled={saving || !missing.length}>{saving ? "Saving…" : "Save missing details"}</Button>
      </form>
    </SheetContent>
  </Sheet>;
}
