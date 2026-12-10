import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import ProfileSetup from "./ProfileSetup";
import ProfileCompletionGuard from "@/components/ProfileCompletionGuard";
import { profileStatusKey } from "@/lib/profileStatus";

const { write } = vi.hoisted(() => ({ write: vi.fn() }));
vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "creator" }, role: "influencer", loading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "creator", phone: "1234567890" } } }) },
    rpc: async () => ({ data: [] }),
    from: (table: string) => {
      if (table === "niches") return { select: async () => ({ data: [{ name: "Travel" }] }) };
      const row = { full_name: "Test Creator", instagram_handle: "creator", followers_count: 10,
        city: "Delhi", state: "Delhi", niches: ["Travel"] };
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }),
        update: (fields: object) => {
          write(fields);
          return { eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: "profile" } }) }) }) };
        },
      };
    },
  },
}));

it("enters the dashboard after one save with photo and payout skipped and an incomplete status cached", async () => {
  const client = new QueryClient();
  client.setQueryData(profileStatusKey("creator"), { completed: false, isMagicLink: false });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/profile-setup"]}>
    <Routes>
      <Route path="/profile-setup" element={<ProfileSetup />} />
      <Route path="/dashboard" element={<ProfileCompletionGuard>Creator dashboard</ProfileCompletionGuard>} />
    </Routes>
  </MemoryRouter></QueryClientProvider>);
  for (let step = 1; step <= 4; step++) {
    const next = await screen.findByRole("button", { name: "Next" });
    expect(next).toBeEnabled();
    fireEvent.click(next);
  }
  fireEvent.click(screen.getByRole("button", { name: "Finish setup" }));
  expect(await screen.findByText("Creator dashboard")).toBeInTheDocument();
  expect(write).toHaveBeenCalledTimes(1);
  const fields = write.mock.calls[0][0];
  expect(fields.profile_completed).toBe(true);
  expect(fields).not.toHaveProperty("profile_image_url");
  expect(fields).not.toHaveProperty("upi_id");
});
