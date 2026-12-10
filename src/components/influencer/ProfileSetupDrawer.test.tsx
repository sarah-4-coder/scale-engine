import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import ProfileSetupDrawer from "./ProfileSetupDrawer";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "creator" } } }) },
    from: () => ({
      update: (fields: object) => {
        update(fields);
        const query = { eq: () => query, select: () => query, single: async () => ({ data: { id: "profile" } }) };
        return query;
      },
    }),
  },
}));

it("shows only the missing phone and reports it saved after the write succeeds", async () => {
  const profile = { id: "profile", full_name: "Creator", instagram_handle: "creator", niches: ["Travel"], profile_image_url: "/photo.png" };
  const saved = vi.fn();
  const setOpen = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><ProfileSetupDrawer open profile={profile}
    onOpenChange={setOpen} onProfileUpdate={saved} /></QueryClientProvider>);
  expect(screen.queryByLabelText("Full name")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "+91 99999 99999" } });
  fireEvent.click(screen.getByRole("button", { name: "Save missing details" }));
  await waitFor(() => expect(setOpen).toHaveBeenCalledWith(false));
  expect(update).toHaveBeenCalledWith({ phone_number: "+919999999999", profile_completed: true });
  expect(saved).toHaveBeenCalledWith({ phone_number: "+919999999999" });
});
