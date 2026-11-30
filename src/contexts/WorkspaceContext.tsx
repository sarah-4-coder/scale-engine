import { agencyProfileOptions } from "@/lib/agencyProfile";
import { useWorkspaceRealtime } from "@/hooks/useWorkspaceRealtime";
import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";

type Brand = Tables<"brand_profiles">;
const emptyBrands: Brand[] = [];

interface WorkspaceContextType {
  activeBrandId: string | null;
  setActiveBrandId: (id: string | null) => void;
  brands: Brand[];
  isLoading: boolean;
  isAgency: boolean;
  error: Error | null;
  fetchWorkspaces: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export const WorkspaceProvider = ({ children }: { children: ReactNode }) => {
  const { user, role, loading } = useAuth();
  const userId = user?.id;
  const isAgency = role === "agency";
  const agency = useQuery({
    ...agencyProfileOptions(userId ?? ""),
    enabled: !loading && !!userId && isAgency,
  });
  const agencyId = agency.data?.id;
  const storageKey = userId ? "active_brand_id:" + userId : null;
  const [selection, setSelection] = useState<{ key: string; id: string | null }>();
  const { data: brands = emptyBrands, isLoading, error, refetch } = useQuery({
    queryKey: ["workspaces", userId, role],
    enabled: !loading && !!userId && (role === "brand" || (isAgency && !!agencyId)),
    queryFn: async ({ signal }) => {
      if (!userId) return emptyBrands;

      const query = supabase.from("brand_profiles").select("*");
      const { data, error } = await (agencyId ? query.eq("agency_id", agencyId) : query.eq("user_id", userId))
        .order("created_at", { ascending: true }).abortSignal(signal);
      if (error) throw error;
      return data ?? emptyBrands;
    },
  });

  useWorkspaceRealtime(userId, role, brands.map(brand => brand.id).sort().join(","), agencyId);

  const selectedId = selection?.key === storageKey ? selection?.id : null;
  const savedId = storageKey ? localStorage.getItem(storageKey) ?? localStorage.getItem("active_brand_id") : null;
  const activeBrandId = brands.find(brand => brand.id === selectedId)?.id
    ?? brands.find(brand => brand.id === savedId)?.id ?? brands[0]?.id ?? null;

  const setActiveBrandId = (id: string | null) => {
    if (!storageKey) return;
    setSelection({ key: storageKey, id });
    if (id) localStorage.setItem(storageKey, id);
    else localStorage.removeItem(storageKey);
  };

  const fetchWorkspaces = useCallback(async () => {
    if (isAgency && !agencyId) await agency.refetch();
    else await refetch();
  }, [agency.refetch, agencyId, isAgency, refetch]);

  return (
    <WorkspaceContext.Provider value={{ activeBrandId, setActiveBrandId, brands, isAgency,
      isLoading: loading || agency.isLoading || isLoading, error: agency.error ?? error, fetchWorkspaces }}>
      {children}
    </WorkspaceContext.Provider>
  );
};

export const useWorkspace = () => {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace must be used within a WorkspaceProvider");
  return context;
};
