import { useAuth } from "@/hooks/useAuth";
import { useDashboardStats } from "@/hooks/useCampaigns";
import { StudioSettingsTabs } from "@/components/influencer/CreatorStudio";
import { readCreatorPayoutDetails } from "@/lib/creatorPayoutDetails";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { CreditCard, Landmark, CheckCircle2 } from "lucide-react";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";

const PaymentSettings = () => {
  const { user } = useAuth();
  const { data: totals } = useDashboardStats(user?.id ?? "");
  const payout = (value?: number) => value == null ? "—" : "₹" + value.toLocaleString("en-IN");
  const { theme, themeKey } = useInfluencerTheme();
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"upi" | "bank">("upi");

  // Form state
  const [upiId, setUpiId] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [razorpayId, setRazorpayId] = useState<string | null>(null);

  useEffect(() => {
    const fetchPaymentDetails = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [profile] = await readCreatorPayoutDetails({ userId: user.id });

      if (profile) {
        setUpiId(profile.upi_id || "");
        setBankName(profile.bank_name || "");
        setAccountNumber(profile.account_number || "");
        setIfscCode(profile.ifsc_code || "");
        setBankAccountName(profile.bank_account_name || "");
        setRazorpayId(profile.razorpay_account_id || null);
        
        if (!profile.upi_id && (profile.bank_name || profile.account_number)) {
            setActiveTab("bank");
        }
      }
    };

    void fetchPaymentDetails().catch(() => toast.error("Couldn’t load payout details."));
  }, []);

  const handleSave = async () => {
    if (isLoading) return;
    const upi = upiId.trim();
    const account = accountNumber.trim();
    const ifsc = ifscCode.trim().toUpperCase();
    if (activeTab === "upi" && !/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(upi)) {
      toast.error("Enter a valid UPI ID.");
      return;
    }
    if (activeTab === "bank" && (!bankName.trim() || !bankAccountName.trim() ||
      !/^\d{6,18}$/.test(account) || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))) {
      toast.error("Check the account holder, bank name, account number, and IFSC.");
      return;
    }

    setIsLoading(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error("Please sign in again to update payout details.");

      const payload = activeTab === "upi"
        ? { upi_id: upi }
        : {
            bank_name: bankName.trim(),
            account_number: account,
            bank_account_number: account,
            ifsc_code: ifsc,
            bank_ifsc_code: ifsc,
            bank_account_name: bankAccountName.trim(),
          };
      const { error } = await supabase.from("influencer_profiles")
        .update(payload).eq("user_id", user.id).select("id").single();
      if (error) throw new Error("We couldn’t save your payout details. Please try again.");
      toast.success("Payout details saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn’t save your payout details.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden transition-colors duration-500" style={{ background: theme.background }}>
      
      <main className="creator-page relative z-10 container mx-auto px-4 py-5 sm:py-8 max-w-2xl">
        <div className="studio-columns"><section className="studio-panel"><StudioSettingsTabs />
        <div className="mb-4">
          <p className={theme.muted}>If you save both methods, UPI is used for platform payouts.</p>
          {razorpayId && (
            <div className={`mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full ${themeKey === 'light' ? 'bg-blue-500/10 border-blue-500/20 text-primary' : 'bg-blue-500/10 border-blue-500/20 text-primary'} text-xs font-bold uppercase tracking-wider border`}>
              <CheckCircle2 size={12} />
              Razorpay Linked: {razorpayId}
            </div>
          )}
        </div>

        <div className="flex gap-4 mb-6">
          <button
            onClick={() => setActiveTab("upi")} aria-pressed={activeTab === "upi"}
            className={`flex-1 flex items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all ${
              activeTab === "upi" 
                ? (themeKey === 'dark' ? "border-blue-600 bg-blue-600/10 text-primary" : "border-blue-600 bg-blue-600/10 text-primary")
                : `${themeKey === 'dark' ? 'border-white/10 bg-white/5 text-white/50' : 'border-black/5 bg-black/5 text-black/50'} hover:border-blue-500/30`
            }`}
          >
            <CreditCard size={20} />
            <span className="font-semibold">UPI ID</span>
            {activeTab === "upi" && <CheckCircle2 size={16} className="ml-auto" />}
          </button>
          <button
            onClick={() => setActiveTab("bank")} aria-pressed={activeTab === "bank"}
            className={`flex-1 flex items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all ${
              activeTab === "bank" 
                ? (themeKey === 'dark' ? "border-blue-600 bg-blue-600/10 text-primary" : "border-blue-600 bg-blue-600/10 text-primary")
                : `${themeKey === 'dark' ? 'border-white/10 bg-white/5 text-white/50' : 'border-black/5 bg-black/5 text-black/50'} hover:border-blue-500/30`
            }`}
          >
            <Landmark size={20} />
            <span className="font-semibold">Bank Transfer</span>
            {activeTab === "bank" && <CheckCircle2 size={16} className="ml-auto" />}
          </button>
        </div>

        <Card className={`${theme.card} border-white/10`}>
          <CardHeader>
            <CardTitle className={theme.text}>{activeTab === "upi" ? "UPI Details" : "Bank Account Details"}</CardTitle>
            <CardDescription className={theme.muted}>
              {activeTab === "upi" 
                ? "Enter your UPI ID (e.g., username@bank)" 
                : "Enter your bank account information for direct transfers."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {activeTab === "upi" ? (
              <div className="space-y-2">
                <Label htmlFor="upiId" className={theme.text}>UPI ID</Label>
                <Input
                  id="upiId"
                  placeholder="name@okaxis"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className={`${themeKey === 'light' ? 'bg-white text-slate-900 border-slate-200' : 'bg-white/5 text-white border-white/10'}`}
                />
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="bankAccountName" className={theme.text}>Account Holder Name</Label>
                  <Input
                    id="bankAccountName"
                    placeholder="John Doe"
                    value={bankAccountName}
                    onChange={(e) => setBankAccountName(e.target.value)}
                    className={`${themeKey === 'light' ? 'bg-white text-slate-900 border-slate-200' : 'bg-white/5 text-white border-white/10'}`}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="bankName" className={theme.text}>Bank Name</Label>
                  <Input
                    id="bankName"
                    placeholder="HDFC Bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className={`${themeKey === 'light' ? 'bg-white text-slate-900 border-slate-200' : 'bg-white/5 text-white border-white/10'}`}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="accountNumber" className={theme.text}>Account Number</Label>
                  <Input
                    id="accountNumber"
                    placeholder="1234567890"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    className={`${themeKey === 'light' ? 'bg-white text-slate-900 border-slate-200' : 'bg-white/5 text-white border-white/10'}`}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ifscCode" className={theme.text}>IFSC Code</Label>
                  <Input
                    id="ifscCode"
                    placeholder="HDFC0001234"
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value)}
                    className={`${themeKey === 'light' ? 'bg-white text-slate-900 border-slate-200' : 'bg-white/5 text-white border-white/10'}`}
                  />
                </div>
              </>
            )}

            <Button 
                onClick={handleSave} 
                disabled={isLoading} 
                className={`w-full mt-6 ${themeKey === 'dark' ? 'bg-primary hover:bg-primary/90' : 'bg-primary hover:bg-primary/90'} text-white font-bold h-12 rounded-xl`}
            >
              {isLoading ? "Saving..." : "Save Payment Details"}
            </Button>
          </CardContent>
        </Card>
        </section>
        <aside className="studio-side">
          <div className="studio-profile-hero">
            <div>
              <p className="studio-muted">Paid so far</p>
              <strong className="studio-stat-value">{payout(totals?.earnings)}</strong>
              <p className="studio-muted mt-3">Awaiting payout</p>
              <strong className="studio-stat-value">{payout(totals?.awaitingPayout)}</strong>
            </div>
          </div>
          <section className="studio-panel">
            <h2 className="text-lg font-bold">Why add payout details?</h2>
            <p className="studio-muted">Your campaign payouts are sent to the payment details saved here.</p>
          </section>
        </aside>
        </div>
      </main>
    </div>
  );
};

export default PaymentSettings;
