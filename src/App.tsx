import CreatorStudio from "@/components/influencer/CreatorStudio";
import { useLocation } from "react-router-dom";
import { AccountFrame } from "./components/auth/AccountFrame";
import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";

// ============================================
// EAGER LOADED COMPONENTS
// ============================================
import Index from "./pages/Index";
import CreatorAppearance from "./theme/CreatorAppearance";
import BusinessNavigation from "./components/BusinessNavigation";
import NotFound from "./pages/NotFound";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ProtectedRoute from "./components/ProtectedRoute";
import ProfileCompletionGuard from "./components/ProfileCompletionGuard";
import BrandProfileCompletionGuard from "./components/BrandProfileCompletionGuard";
import AgencyProfileCompletionGuard from "./components/AgencyProfileCompletionGuard";

// NEW: Brand Theme Layout
import BrandLayout from "./layouts/BrandLayout";

// NEW: Brand Pages
import BrandLogin from "./pages/brand/BrandLogin";
import BrandSignup from "./pages/brand/BrandSignup";
import AgencySignup from "./pages/agency/AgencySignup";
import AdminManageBrands from "./pages/admin/AdminManageBrands";
import LiveMediaKit from "./pages/influencer/LiveMediaKit";
import AdminBlockedInfluencers from "./pages/admin/AdminBlockedInfluencers";
import MediaKitSetup from "./pages/influencer/Mediakitsetup";
import { RosterSessionBanner } from "./components/RosterSessionBanner";
import { useMagicLinkApplication } from "./hooks/useMagicLinkApplication";

// ============================================
// LAZY LOADED COMPONENTS
// ============================================
// Influencer routes
const InfluencerDashboard = lazy(() => import("./pages/InfluencerDashboard"));
const ProfileSetup = lazy(() => import("./pages/ProfileSetup"));
const AccountSetup = lazy(() => import("./pages/influencer/AccountSetup"));
const AllCampaigns = lazy(() => import("./pages/influencer/AllCampaigns"));
const MyCampaigns = lazy(() => import("./pages/influencer/MyCampaigns"));
const CampaignDetail = lazy(() => import("./pages/influencer/CampaignDetail"));
const PaymentSettings = lazy(() => import("./pages/influencer/PaymentSettings"));
const PublicCampaignPreview = lazy(() => import("./pages/influencer/PublicCampaignPreview"));
const MagicLinkEntry = lazy(() => import("./pages/influencer/MagicLinkEntry"));
const CampaignApply = lazy(() => import("./pages/influencer/CampaignApply"));
const InfluencerLogin = lazy(() => import("./pages/influencer/InfluencerLogin"));
const Leads = lazy(() => import("./pages/influencer/Leads"));

// Admin routes
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const CreateCampaign = lazy(() => import("./pages/admin/CreateCampaign"));
const AdminNegotiations = lazy(() => import("./pages/admin/Negotiations"));
const AdminCampaignDetails = lazy(
  () => import("./pages/admin/AdminCampaignDetails"),
);
const AdminAllCampaigns = lazy(() => import("./pages/admin/AdminAllCampaigns"));
const AdminCampaignAppliedInfluencers = lazy(
  () => import("./pages/admin/AdminCampaignAppliedInfluencers"),
);
const AdminManageInfluencers = lazy(
  () => import("./pages/admin/AdminManageInfluencers"),
);
const AdminFinancials = lazy(() => import("./pages/admin/AdminFinancials"));
const AdminPaymentCenter = lazy(() => import("./pages/admin/AdminPaymentCenter"));
const WorkspacePayments = lazy(() => import("./pages/brand/WorkspacePayments"));
const CreatorSourcing = lazy(() => import("./pages/brand/CreatorSourcing"));
const DiscoveryContactSettings = lazy(() => import("./pages/influencer/DiscoveryContactSettings"));

const BrandDashboard = lazy(() => import("./pages/brand/BrandDashboard"));
const BrandProfileSetup = lazy(() => import("./pages/brand/BrandProfileSetup"));
const AgencyCampaigns = lazy(() => import("./pages/agency/AgencyCampaigns"));
const BrandAllCampaigns = lazy(() => import("./pages/brand/BrandAllCampaigns"));
const BrandCreateCampaign = lazy(
  () => import("./pages/brand/BrandCreateCampaign"),
);
const BrandCampaignDetails = lazy(
  () => import("./pages/brand/Brandcampaigndetails"),
);
const BrandCampaignCRM = lazy(
  () => import("./pages/brand/BrandCampaignCRM"),
);
const BrandInfluencers = lazy(() => import("./pages/brand/Brandinfluencers"));
const BrandProfile = lazy(() => import("./pages/brand/BrandProfile"));

// NEW: Agency routes (lazy loaded)
const AgencyDashboard = lazy(() => import("./pages/agency/AgencyDashboard"));
const AgencyProfileSetup = lazy(() => import("./pages/agency/AgencyProfileSetup"));
const AgencyProfile = lazy(() => import("./pages/agency/AgencyProfile"));
const AgencyRoster = lazy(() => import("./pages/agency/RosterManagement"));

// ============================================
// OPTIMIZED QUERY CLIENT
// ============================================
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

// ============================================
// LOADING FALLBACK
// ============================================
const PageLoader = () => (
  <div className="min-h-screen bg-background flex items-center justify-center">
    <div className="text-center space-y-4">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary mx-auto"></div>
      <p className="text-muted-foreground text-sm">Loading...</p>
    </div>
  </div>
);

// ============================================
// AUTH PAGE REDIRECT
// ============================================
const AuthPage = ({ children }: { children: React.ReactNode }) => {
  const { state } = useLocation();
  const { user, role, loading } = useAuth();

  if (loading) {
    return <PageLoader />;
  }

  if (user && role) {
    const pricing = role === "agency" ? "/agency/pricing" : role === "brand" ? "/company/pricing" : null;
    if (pricing && state?.returnTo?.pathname === pricing) return <Navigate to={state.returnTo} replace />;
    const campaignSlug = sessionStorage.getItem("invited_via") && sessionStorage.getItem("campaign_context_slug");
    return (
      <Navigate
        to={
          role === "admin"
            ? "/admin"
            : role === "agency"
              ? "/agency/dashboard"
              : role === "brand"
                ? "/company/dashboard"
                : campaignSlug
                  ? "/i/" + encodeURIComponent(campaignSlug)
                  : "/dashboard"
        }
        replace
      />
    );
  }

  return <>{children}</>;
};

// ============================================
// APP ROUTES
// ============================================
const AppRoutes = () => {
  useMagicLinkApplication();
  return (
    <Routes>
      {/* Landing page */}
      <Route path="/" element={<Index />} />
      <Route path="/creators/:handle" element={<LiveMediaKit />} />
      <Route path="/i/:slug" element={<Suspense fallback={<PageLoader />}><PublicCampaignPreview /></Suspense>} />
      <Route path="/join/:hash" element={<Suspense fallback={<PageLoader />}><MagicLinkEntry /></Suspense>} />
      <Route path="/apply/:id" element={<Suspense fallback={<PageLoader />}><CampaignApply /></Suspense>} />
      <Route path="/influencer-login" element={<Suspense fallback={<PageLoader />}><AccountFrame role="creator"><InfluencerLogin /></AccountFrame></Suspense>} />

      {/* Influencer Auth routes */}
      <Route
        path="/login"
        element={
          <AuthPage>
            <AccountFrame role="creator"><Login /></AccountFrame>
          </AuthPage>
        }
      />
      <Route
        path="/signup"
        element={
          <AuthPage>
            <AccountFrame role="creator"><Signup /></AccountFrame>
          </AuthPage>
        }
      />

      {/* NEW: Brand Auth routes */}
      <Route
        path="/company/login"
        element={
          <AuthPage>
            <AccountFrame role="brand"><BrandLogin /></AccountFrame>
          </AuthPage>
        }
      />
      <Route
        path="/company/signup"
        element={
          <AuthPage>
            <AccountFrame role="brand"><BrandSignup /></AccountFrame>
          </AuthPage>
        }
      />

      <Route path="/agency/login" element={<AuthPage><AccountFrame role="agency"><BrandLogin agency /></AccountFrame></AuthPage>} />

      {/* NEW: Agency Auth routes */}
      <Route
        path="/agency/signup"
        element={
          <AuthPage>
            <AccountFrame role="agency"><AgencySignup /></AccountFrame>
          </AuthPage>
        }
      />

      {/* ========================================
          NEW: BRAND ROUTES - WRAPPED WITH BRANDLAYOUT
      ======================================== */}
      <Route
        path="/company/dashboard"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandDashboard />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/profile-setup"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandLayout>
              <Suspense fallback={<PageLoader />}>
                <AccountFrame role="brand" setup><BrandProfileSetup /></AccountFrame>
              </Suspense>
            </BrandLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/campaigns"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandAllCampaigns />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/campaigns/new"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandCreateCampaign />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/campaigns/:id"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandCampaignDetails />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/campaigns/:id/crm"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandCampaignCRM />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/profile"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandProfile />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />
      {([
        { path: "/company/finance" },
        { path: "/company/finance/campaigns", section: "campaigns" },
        { path: "/company/finance/ledger", section: "ledger" },
        { path: "/company/pricing", section: "pricing" },
      ] as const).map(({ path, ...page }) => (
        <Route key={path} path={path} element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <Suspense fallback={<PageLoader />}><BrandLayout><WorkspacePayments {...page} /></BrandLayout></Suspense>
          </ProtectedRoute>
        } />
      ))}
      {([
        { path: "/agency/finance" },
        { path: "/agency/finance/campaigns", section: "campaigns" },
        { path: "/agency/finance/ledger", section: "ledger" },
        { path: "/agency/pricing", section: "pricing" },
      ] as const).map(({ path, ...page }) => (
        <Route key={path} path={path} element={
          <ProtectedRoute allowedRoles={["agency"]}>
            <Suspense fallback={<PageLoader />}><BrandLayout><WorkspacePayments agencyView {...page} /></BrandLayout></Suspense>
          </ProtectedRoute>
        } />
      ))}

      <Route
        path="/company/influencers"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <BrandInfluencers />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/company/roster"
        element={
          <ProtectedRoute allowedRoles={["brand", "agency"]}>
            <BrandProfileCompletionGuard>
              <BrandLayout>
                <Suspense fallback={<PageLoader />}>
                  <AgencyRoster />
                </Suspense>
              </BrandLayout>
            </BrandProfileCompletionGuard>
          </ProtectedRoute>
        }
      />
      <Route path="/company/sourcing" element={
        <ProtectedRoute allowedRoles={["brand", "agency"]}>
          <Suspense fallback={<PageLoader />}><BrandLayout><CreatorSourcing /></BrandLayout></Suspense>
        </ProtectedRoute>
      } />
      <Route path="/company/client-finance" element={
        <ProtectedRoute allowedRoles={["agency"]}>
          <BrandProfileCompletionGuard>
            <Suspense fallback={<PageLoader />}><BrandLayout><WorkspacePayments clientView /></BrandLayout></Suspense>
          </BrandProfileCompletionGuard>
        </ProtectedRoute>
      } />
      <Route path="/dashboard/settings/discovery-contact" element={
        <ProtectedRoute allowedRoles={["influencer"]}>
          <ProfileCompletionGuard>
            <Suspense fallback={<PageLoader />}><CreatorStudio><DiscoveryContactSettings /></CreatorStudio></Suspense>
          </ProfileCompletionGuard>
        </ProtectedRoute>
      } />
      <Route path="/admin/sourcing" element={
        <ProtectedRoute allowedRoles={["admin"]}>
          <Suspense fallback={<PageLoader />}><CreatorSourcing admin /></Suspense>
        </ProtectedRoute>
      } />

      {/* ========================================
          NEW: AGENCY ROUTES
      ======================================== */}
      <Route
        path="/agency/dashboard"
        element={
          <ProtectedRoute allowedRoles={["agency"]}>
            <AgencyProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <BrandLayout><AgencyDashboard /></BrandLayout>
              </Suspense>
            </AgencyProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route path="/agency/campaigns" element={
        <ProtectedRoute allowedRoles={["agency"]}>
          <AgencyProfileCompletionGuard>
            <Suspense fallback={<PageLoader />}><BrandLayout><AgencyCampaigns /></BrandLayout></Suspense>
          </AgencyProfileCompletionGuard>
        </ProtectedRoute>
      } />
      <Route
        path="/agency/profile"
        element={
          <ProtectedRoute allowedRoles={["agency"]}>
            <AgencyProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}><BrandLayout><AgencyProfile /></BrandLayout></Suspense>
            </AgencyProfileCompletionGuard>
          </ProtectedRoute>
        }
      />
      <Route
        path="/agency/onboarding"
        element={
          <ProtectedRoute allowedRoles={["agency"]}>
            <Suspense fallback={<PageLoader />}>
              <BrandLayout><AccountFrame role="agency" setup><AgencyProfileSetup /></AccountFrame></BrandLayout>
            </Suspense>
          </ProtectedRoute>
        }
      />
      <Route
        path="/agency/roster"
        element={
          <ProtectedRoute allowedRoles={["agency"]}>
            <AgencyProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <BrandLayout><AgencyRoster /></BrandLayout>
              </Suspense>
            </AgencyProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      {/* ========================================
          INFLUENCER ROUTES
      ======================================== */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><InfluencerDashboard /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/account-setup"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <Suspense fallback={<PageLoader />}>
              <AccountFrame role="creator" setup><AccountSetup /></AccountFrame>
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/profile-setup"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <Suspense fallback={<PageLoader />}>
              <AccountFrame role="creator" setup><ProfileSetup /></AccountFrame>
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/campaigns/all"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><AllCampaigns /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/campaigns/my"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><MyCampaigns /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/media-kit/setup"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><MediaKitSetup /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/campaigns/my/:campaignId"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><CampaignDetail /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/leads"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><Leads /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/settings/payment"
        element={
          <ProtectedRoute allowedRoles={["influencer"]}>
            <ProfileCompletionGuard>
              <Suspense fallback={<PageLoader />}>
                <CreatorStudio><PaymentSettings /></CreatorStudio>
              </Suspense>
            </ProfileCompletionGuard>
          </ProtectedRoute>
        }
      />

      {/* ========================================
          ADMIN ROUTES
      ======================================== */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminDashboard />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/campaigns/new"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <CreateCampaign />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/negotiations"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminNegotiations />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/campaigns"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminAllCampaigns />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/campaigns/:id"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminCampaignDetails />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/campaigns/:id/applied"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminCampaignAppliedInfluencers />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/influencers"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminManageInfluencers />
            </Suspense>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/brands"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminManageBrands />
            </Suspense>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/financials"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminPaymentCenter />
            </Suspense>
          </ProtectedRoute>
        }
      />
      {([
        { path: "/admin/financials/payouts", section: "payouts" },
        { path: "/admin/financials/publishing", section: "publishing" },
        { path: "/admin/financials/influencer-purchases", section: "influencer-purchases" },
        { path: "/admin/financials/payment-issues", section: "payment-issues" },
        { path: "/admin/financials/ledger" },
      ] as const).map(({ path, ...page }) => (
        <Route key={path} path={path} element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              {"section" in page ? <AdminPaymentCenter {...page} /> : <AdminFinancials />}
            </Suspense>
          </ProtectedRoute>
        } />
      ))}
      <Route
        path="/admin/blocked-influencers"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <Suspense fallback={<PageLoader />}>
              <AdminBlockedInfluencers/>
            </Suspense>
          </ProtectedRoute>
        }
      />

      {/* Catch-all */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

import { WorkspaceProvider } from "./contexts/WorkspaceContext";

// ============================================
// MAIN APP
// ============================================
const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <WorkspaceProvider>
              <RosterSessionBanner />
              <BusinessNavigation />
              <CreatorAppearance />
              <AppRoutes />
          </WorkspaceProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
