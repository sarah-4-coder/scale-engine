import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BrandDashboard from "./BrandDashboard";

const auth = vi.hoisted(() => ({ role: "brand", user: { id: "user", email: "owner@example.com" } }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/components/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({
    activeBrandId: "client",
    brands: [{ id: "client", company_name: "Example Studio", is_verified: true }],
    isAgency: auth.role === "agency",
    isLoading: false,
  }),
}));
vi.mock("@/lib/workspaceCampaigns", () => ({
  workspaceDashboardOptions: () => ({ queryKey: ["summary"] }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "summary" ? { activeCampaigns: 0 } : [],
    isError: false,
    isPending: false,
  }),
}));

function renderDashboard() {
  render(<MemoryRouter initialEntries={["/company/dashboard"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <BrandDashboard />
  </MemoryRouter>);
  return within(screen.getByRole("main"));
}

describe("workspace dashboard links", () => {
  beforeEach(() => { auth.role = "brand"; });

  it("opens publishing pricing and campaign creation from the direct-brand dashboard", () => {
    const dashboard = renderDashboard();
    expect(dashboard.getByRole("link", { name: "Plans & pricing" })).toHaveAttribute("href", "/company/pricing");
    expect(dashboard.getByRole("link", { name: "Create campaign" })).toHaveAttribute("href", "/company/campaigns/new");
    expect(screen.getByRole("link", { name: "Finance", exact: true })).toHaveAttribute("href", "/company/finance");
  });

  it("keeps an agency client in its own finance view and provides a return to the agency", () => {
    auth.role = "agency";
    const dashboard = renderDashboard();
    expect(dashboard.getByRole("heading", { name: "Example Studio" })).toBeInTheDocument();
    expect(dashboard.queryByRole("link", { name: "Plans & pricing" })).not.toBeInTheDocument();
    expect(dashboard.getByRole("link", { name: "Agency dashboard" })).toHaveAttribute("href", "/agency/dashboard");
    expect(screen.getByRole("link", { name: "Client finance", exact: true })).toHaveAttribute("href", "/company/client-finance");
  });
});
