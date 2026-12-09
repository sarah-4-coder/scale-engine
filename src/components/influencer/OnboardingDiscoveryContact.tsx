import { Input } from "@/components/ui/input";

export type DiscoveryContact = { email: string; phone: string };

export function OnboardingDiscoveryContact({ contact, onChange }: {
  contact: DiscoveryContact;
  onChange: (contact: DiscoveryContact) => void;
}) {
  return (
    <fieldset className="space-y-3 rounded-xl border bg-card/70 p-4 text-foreground">
      <legend className="px-1 text-sm font-semibold">Business contact for Discovery <span className="font-normal text-muted-foreground">(optional)</span></legend>
      <p className="text-xs leading-relaxed text-muted-foreground">Add the business email and phone you use for campaign inquiries. These fields are visible to brands and agencies with verified Discovery access. Leave them blank to finish onboarding without a contact listing.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">Business email
          <Input type="email" maxLength={254} value={contact.email} onChange={event => onChange({ ...contact, email: event.target.value })} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">Business phone
          <Input type="tel" maxLength={24} placeholder="+919876543210" value={contact.phone} onChange={event => onChange({ ...contact, phone: event.target.value })} />
        </label>
      </div>
    </fieldset>
  );
}
