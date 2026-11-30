import { workspaceDashboardOptions } from "@/lib/workspaceCampaigns";
import { useQuery } from "@tanstack/react-query";
/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Activity,
  BarChart3,
  DollarSign,
  TrendingUp,
  Users,
  PlusCircle,
  Clock,
  CheckCircle,
  AlertCircle,
  FileSpreadsheet,
} from "lucide-react";
import { toast } from "sonner";
import BrandNavbar from "@/components/BrandNavbar";
import { Alert, AlertDescription } from "@/components/ui/alert";

import { useWorkspace } from "@/contexts/WorkspaceContext";

const BrandDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activeBrandId, brands, isLoading: workspaceLoading } = useWorkspace();

  const activeBrand = brands.find(brand => brand.id === activeBrandId);
  const summary = useQuery({
    ...workspaceDashboardOptions(user?.id ?? "", activeBrandId ?? ""),
    enabled: !!user && !!activeBrandId && !workspaceLoading,
  });
  const { campaignCount = 0, activeCampaigns = 0, totalApplicants = 0, acceptedInfluencers = 0,
    recentActivities = [] } = summary.data ?? {};
  const loading = workspaceLoading || summary.isLoading;

  if (summary.isError) return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />
      <main className="space-y-3 p-8 text-center" role="alert">
        <p>Couldn’t load this workspace’s dashboard.</p>
        <Button onClick={() => void summary.refetch()}>Try again</Button>
      </main>
    </div>
  );

  const stats = [
    {
      title: "Total Campaigns",
      value: campaignCount.toString(),
      icon: BarChart3,
      change: "All time",
      color: "text-blue-500",
    },
    {
      title: "Active Campaigns",
      value: activeCampaigns.toString(),
      icon: Activity,
      change: "Currently running",
      color: "text-green-500",
    },
    {
      title: "Total Applicants",
      value: totalApplicants.toString(),
      icon: Users,
      change: "Across all campaigns",
      color: "text-purple-500",
    },
    {
      title: "Accepted Influencers",
      value: acceptedInfluencers.toString(),
      icon: CheckCircle,
      change: "Ready to collaborate",
      color: "text-emerald-500",
    },
  ];

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
      </div>
    );
  }

  // Show pending verification message
  if (!activeBrand?.is_verified) {
    return (
      <div className="min-h-screen bg-background">
        <BrandNavbar />
        <main className="container mx-auto px-4 py-8">
          <div>
            <Card className="border-yellow-500/30 bg-yellow-500/5">
              <CardHeader>
                <div className="flex items-center gap-3 mb-2">
                  <Clock className="h-8 w-8 text-yellow-500" />
                  <CardTitle className="text-2xl">
                    Account Pending Verification
                  </CardTitle>
                </div>
                <CardDescription>
                  Your brand account is currently under review
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-muted-foreground">
                  Thank you for registering with DotFluence! Our team is
                  reviewing your account to ensure the quality and security of
                  our platform.
                </p>
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    You'll receive an email notification once your account is
                    verified. This typically takes 24-48 hours.
                  </AlertDescription>
                </Alert>
                <div className="bg-muted/50 p-4 rounded-lg space-y-2">
                  <h4 className="font-semibold">What happens next?</h4>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    <li>✅ Our team verifies your company details</li>
                    <li>✅ We validate your work email domain</li>
                    <li>✅ You get full access to create campaigns</li>
                    <li>
                      ✅ You can connect with 5,000+ verified influencers
                    </li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />

      <main className="container mx-auto px-4 py-8">
        <div>
          {/* Welcome */}
          <div className="mb-8">
            <h2 className="text-3xl font-bold text-foreground">
              Welcome back, {activeBrand?.company_name}! 🚀
            </h2>
            <p className="text-muted-foreground mt-2">
              Manage your influencer campaigns and collaborations
            </p>
          </div>


          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {stats.map(stat => (
              <div key={stat.title}>
                <Card className="bg-card border-border/50 hover:border-primary/30 transition-colors">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      {stat.title}
                    </CardTitle>
                    <stat.icon className={`h-4 w-4 ${stat.color}`} />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">
                      {stat.value}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {stat.change}
                    </p>
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>

          {/* Main Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Quick Actions */}
            <Card className="bg-card border-border/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PlusCircle className="h-5 w-5 text-primary" />
                  Quick Actions
                </CardTitle>
                <CardDescription>
                  Get started with your campaigns
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  className="w-full justify-start bg-primary text-primary-foreground hover:bg-primary/90 h-auto py-4"
                  onClick={() => navigate("/company/campaigns/new")}
                >
                  <PlusCircle className="mr-2 h-5 w-5" />
                  <div className="text-left">
                    <div className="font-semibold">Create New Campaign</div>
                    <div className="text-xs opacity-80">
                      Launch your influencer marketing campaign
                    </div>
                  </div>
                </Button>

                <Button
                  className="w-full justify-start h-auto py-4"
                  variant="outline"
                  onClick={() => navigate("/company/campaigns")}
                >
                  <BarChart3 className="mr-2 h-5 w-5" />
                  <div className="text-left">
                    <div className="font-semibold">View All Campaigns</div>
                    <div className="text-xs opacity-80">
                      Monitor campaign performance
                    </div>
                  </div>
                </Button>

                <Button
                  className="w-full justify-start h-auto py-4"
                  variant="outline"
                  onClick={() => navigate("/company/influencers")}
                >
                  <Users className="mr-2 h-5 w-5" />
                  <div className="text-left">
                    <div className="font-semibold">Browse Influencers</div>
                    <div className="text-xs opacity-80">
                      Discover verified creators
                    </div>
                  </div>
                </Button>

                <Button
                  className="w-full justify-start h-auto py-4 border-purple-500/30 hover:border-purple-500/50 hover:bg-purple-500/5"
                  variant="outline"
                  onClick={() => navigate("/company/roster")}
                >
                  <FileSpreadsheet className="mr-2 h-5 w-5 text-purple-500" />
                  <div className="text-left">
                    <div className="font-semibold text-purple-400">Private Roster</div>
                    <div className="text-xs opacity-80">
                      Manage your own creator list
                    </div>
                  </div>
                </Button>
              </CardContent>
            </Card>

            {/* Recent Activities */}
            <Card className="bg-card border-border/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-primary" />
                  Recent Activities
                </CardTitle>
                <CardDescription>Latest updates on your campaigns</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {recentActivities.length > 0 ? (
                  recentActivities.map((activity, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 bg-background/50 rounded-lg hover:bg-background/80 transition-colors"
                    >
                      <div>
                        <p className="font-medium text-foreground text-sm">
                          {activity.action}
                        </p>
                        {activity.details && (
                          <p className="text-xs text-muted-foreground">
                            {activity.details}
                          </p>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {activity.created_at ? timeAgo(activity.created_at) : "—"}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No recent activity. Create your first campaign to get
                    started!
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
};

export default BrandDashboard;

// Helper function
const timeAgo = (date: string) => {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);

  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
  return `${Math.floor(seconds / 86400)} days ago`;
};