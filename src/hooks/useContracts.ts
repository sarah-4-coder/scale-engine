import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/**
 * React Query hooks for contract management
 */

// ============================================
// CONTRACTS
// ============================================

export const useContract = (campaignId: string, influencerId: string) => {
  return useQuery({
    queryKey: ['contract', campaignId, influencerId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contracts')
        .select('*')
        .eq('campaign_id', campaignId)
        .eq('influencer_id', influencerId)
        .maybeSingle();
      
      if (error) throw error;
      return data;
    },
    staleTime: 1 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
    enabled: !!campaignId && !!influencerId,
  });
};
