import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Clock3, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const formatPaymentDate = (value: string) =>
  new Date(value.length === 10 ? value + "T00:00:00" : value)
    .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/**
 * After the payment deadline the creator says whether the money arrived.
 * "Yes" is final. "No" alerts the brand and the Dotfluence team, and can later be changed to "Yes".
 */
export function CreatorPaymentCheck({ applicationId, paymentDueDate, applicationStatus, amount }: {
  applicationId: string;
  paymentDueDate: string | null | undefined;
  applicationStatus: string;
  amount?: number | null;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<"yes" | "no" | null>(null);
  const canReport = applicationStatus === "paid"
    || (applicationStatus === "completed" && !!paymentDueDate && paymentDueDate < todayInIndia());

  const report = useQuery({
    queryKey: ["my-payment-report", applicationId],
    enabled: canReport,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_my_payment_report", { application: applicationId });
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });

  const send = useMutation({
    mutationFn: async (received: boolean) => {
      const { error } = await supabase.rpc("report_creator_payment", { application: applicationId, received });
      if (error) throw error;
      return received;
    },
    onSuccess: (received) => {
      setConfirming(null);
      void queryClient.invalidateQueries({ queryKey: ["my-payment-report", applicationId] });
      toast.success(received ? "Payment confirmed. Thank you!" : "Reported. The brand and our team have been notified.");
    },
    onError: (error: Error) => {
      setConfirming(null);
      toast.error(error.message || "Couldn’t save your answer. Try again.");
    },
  });

  if (!canReport || report.isLoading || report.isError) return null;
  const answer = report.data;
  const amountText = amount != null ? "₹" + amount.toLocaleString("en-IN") : "this payment";

  if (answer?.received) {
    return (
      <div className="studio-payment-check" data-state="done">
        <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">You confirmed this payment</p>
          <p className="studio-payment-check-sub"><Lock className="mr-1 inline size-3" aria-hidden="true" />Confirmed on {formatPaymentDate(answer.reported_at)}</p>
        </div>
      </div>
    );
  }

  if (answer && !answer.received && confirming !== "yes") {
    return (
      <div className="studio-payment-check" data-state="waiting">
        <div className="flex items-start gap-3">
          <Clock3 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">You reported this payment as not received</p>
            <p className="studio-payment-check-sub">Reported on {formatPaymentDate(answer.reported_at)}. The brand and our team are following up.</p>
          </div>
        </div>
        <button type="button" className="studio-payment-check-secondary" onClick={() => setConfirming("yes")}>
          It has arrived now
        </button>
      </div>
    );
  }

  if (confirming) {
    const yes = confirming === "yes";
    return (
      <div className="studio-payment-check" role="group" aria-label="Confirm your answer">
        <p className="font-semibold">{yes ? `Confirm you received ${amountText}?` : "Report that you haven’t been paid?"}</p>
        <p className="studio-payment-check-sub">
          {yes ? "Check your bank account first. You can’t change this after confirming."
               : "We’ll notify the brand and the Dotfluence team right away."}
        </p>
        <div className="studio-payment-check-actions">
          <button type="button" className="studio-payment-check-primary" disabled={send.isPending} onClick={() => send.mutate(yes)}>
            {send.isPending ? "Saving…" : yes ? "Yes, I received it" : "Report not received"}
          </button>
          <button type="button" className="studio-payment-check-secondary" disabled={send.isPending} onClick={() => setConfirming(null)}>
            Go back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="studio-payment-check" role="group" aria-label="Payment confirmation">
      <p className="font-semibold">Did you receive {amountText}?</p>
      <div className="studio-payment-check-actions">
        <button type="button" className="studio-payment-check-primary" onClick={() => setConfirming("yes")}>Yes, received</button>
        <button type="button" className="studio-payment-check-secondary" onClick={() => setConfirming("no")}>No, not yet</button>
      </div>
    </div>
  );
}
