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
  const storageKey = userId ? "active_brand_id:" + userId : null;
  const [selection, setSelection] = useState<{ key: string; id: string | null }>();
  const { data: brands = emptyBrands, isLoading, error, refetch } = useQuery({
    queryKey: ["workspaces", userId, role],
    enabled: !loading && !!userId && (isAgency || role === "brand"),
    queryFn: async () => {
      if (!userId) return emptyBrands;

      let agencyId: string | undefined;
      if (isAgency) {
        const { data, error } = await supabase.from("agency_profiles")
          .select("id").eq("user_id", userId).maybeSingle();
        if (error) throw error;
        if (!data) return emptyBrands;
        agencyId = data.id;
      }

      const query = supabase.from("brand_profiles").select("*");
      const { data, error } = await (agencyId ? query.eq("agency_id", agencyId) : query.eq("user_id", userId))
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? emptyBrands;
    },
  });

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
    await refetch();
  }, [refetch]);

  return (
    <WorkspaceContext.Provider value={{ activeBrandId, setActiveBrandId, brands, isAgency,
      isLoading: loading || isLoading, error, fetchWorkspaces }}>
      {children}
    </WorkspaceContext.Provider>
  );
};

export const useWorkspace = () => {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace must be used within a WorkspaceProvider");
  return context;
};
