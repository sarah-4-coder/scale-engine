import { supabase } from "@/integrations/supabase/client";

type ContactScope = { userId: string } | { creatorIds: string[]; campaignId?: string };

export async function readCreatorContacts(scope: ContactScope) {
  if ("creatorIds" in scope && scope.creatorIds.length === 0) return [];
  const { data, error } = await supabase.rpc("read_creator_contacts", "creatorIds" in scope
    ? { creator_ids: scope.creatorIds, target_campaign: scope.campaignId } : {});
  if (error) throw error;
  return data ?? [];
}

export async function saveOnboardingDiscoveryContact(contact: { email: string; phone: string }) {
  const email = contact.email.trim();
  const phone = contact.phone.trim().replace(/[\s-]/g, "");
  if (!email && !phone) return;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid business email.");
  if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Enter the business phone with its international country code, starting with +.");
  const { error } = await supabase.rpc("save_discovery_contact_settings", { email, phone });
  if (error) throw error;
}
