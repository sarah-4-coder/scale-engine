import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useWorkspace } from '@/contexts/WorkspaceContext';

const BrandProfileCompletionGuard = ({ children }: { children: ReactNode }) => {
  const { brands, activeBrandId, isAgency, isLoading, error, fetchWorkspaces } = useWorkspace();

  if (isLoading) return <p className="p-8 text-center" role="status">Loading workspaces…</p>;
  if (error) {
    return (
      <div className="space-y-3 p-8 text-center" role="alert">
        <p>We couldn’t load your workspaces.</p>
        <button className="underline" onClick={() => void fetchWorkspaces()}>Try again</button>
      </div>
    );
  }
  if (!isAgency && !brands.find(brand => brand.id === activeBrandId)?.profile_completed) {
    return <Navigate to="/company/profile-setup" replace />;
  }
  if (isAgency && !activeBrandId) return <Navigate to="/agency/dashboard" replace />;
  return <>{children}</>;
};

export default BrandProfileCompletionGuard;
