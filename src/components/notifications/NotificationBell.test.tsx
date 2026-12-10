import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NotificationBell } from "./NotificationBell";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ role: "influencer" }) }));
vi.mock("@/theme/useInfluencerTheme", () => ({ useInfluencerTheme: () => ({ themeKey: "dark" }) }));
vi.mock("@/hooks/useNotifications", () => ({ useNotifications: () => ({ unreadCount: 0, notifications: [] }) }));
vi.mock("@/components/influencer/CreatorPhoneAccess", () => ({ CreatorPhoneAccess: () => null }));
vi.mock("./NotificationDrawer", () => ({ NotificationDrawer: () => <div role="region" aria-label="Notification panel">Updates</div> }));

it("keeps the notification panel open for inside taps and closes it for outside taps or Escape", () => {
  render(<><NotificationBell /><button>Outside</button></>);
  const trigger = screen.getByRole("button", { name: "Notifications" });
  fireEvent.click(trigger);
  fireEvent.pointerDown(screen.getByText("Updates"));
  expect(screen.getByRole("region", { name: "Notification panel" })).toBeInTheDocument();
  fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
  expect(screen.queryByRole("region")).not.toBeInTheDocument();
  fireEvent.click(trigger);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("region")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
