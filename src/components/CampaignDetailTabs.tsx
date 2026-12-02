import type { ReactNode } from "react";
import { CreditCard, LayoutGrid } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { CampaignCheckoutFinance } from "@/components/CampaignCheckoutFinance";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function CampaignDetailTabs({ campaignId, children, onOpenPayouts }: {
  campaignId: string;
  children: ReactNode;
  onOpenPayouts?: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "payouts" ? "payouts" : "overview";

  return (
    <Tabs value={tab} activationMode="manual" onValueChange={value => {
      const next = new URLSearchParams(params);
      if (value === "payouts") {
        next.set("tab", "payouts");
        onOpenPayouts?.();
      } else {
        next.delete("tab");
      }
      setParams(next, { preventScrollReset: true });
    }}>
      <TabsList aria-label="Campaign sections" className="mb-5 grid h-auto w-full grid-cols-[auto_1fr] gap-1 rounded-xl p-1 sm:inline-grid sm:w-auto">
        <TabsTrigger value="overview" className="gap-2 rounded-lg px-3 py-2.5 sm:px-5">
          <LayoutGrid className="size-4" /> Overview
        </TabsTrigger>
        <TabsTrigger value="payouts" className="gap-2 rounded-lg px-3 py-2.5 sm:px-5">
          <CreditCard className="size-4" /> Funding &amp; payouts
        </TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="mt-0 space-y-6">{children}</TabsContent>
      <TabsContent value="payouts" className="mt-0">
        <CampaignCheckoutFinance campaignId={campaignId} />
      </TabsContent>
    </Tabs>
  );
}
