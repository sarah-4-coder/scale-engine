import { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { agencyProfileOptions } from "@/lib/agencyProfile";
import { useAuth } from "@/hooks/useAuth";

const AgencyProfileCompletionGuard = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const { data: profile, isLoading, isError, refetch } = useQuery({
    ...agencyProfileOptions(user?.id ?? ""),
    enabled: !!user?.id,
  });

  if (isLoading) return <p className="p-8 text-center" role="status">Loading your agency profile…</p>;
  if (isError) return (
    <div className="space-y-3 p-8 text-center" role="alert">
      <p>We couldn’t check your agency profile.</p>
      <button className="underline" onClick={() => void refetch()}>Try again</button>
    </div>
  );
  if (!profile?.profile_completed) return <Navigate to="/agency/onboarding" replace />;
  return <>{children}</>;
};

export default AgencyProfileCompletionGuard;
