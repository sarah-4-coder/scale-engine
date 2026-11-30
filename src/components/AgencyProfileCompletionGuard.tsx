import { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

const AgencyProfileCompletionGuard = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const { data: completed, isLoading, isError, refetch } = useQuery({
    queryKey: ["agencyProfileStatus", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("agency_profiles")
        .select("profile_completed").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data?.profile_completed === true;
    },
  });

  if (isLoading) return <p className="p-8 text-center" role="status">Loading your agency profile…</p>;
  if (isError) return (
    <div className="space-y-3 p-8 text-center" role="alert">
      <p>We couldn’t check your agency profile.</p>
      <button className="underline" onClick={() => void refetch()}>Try again</button>
    </div>
  );
  if (!completed) return <Navigate to="/agency/onboarding" replace />;
  return <>{children}</>;
};

export default AgencyProfileCompletionGuard;
