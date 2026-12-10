import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Link } from "react-router-dom";
import { expect, it } from "vitest";
import { setCreatorAppearance } from "@/contexts/InfluencerThemeContext";
import CreatorAppearance from "./CreatorAppearance";

it("remembers the creator palette and removes it when opening a public media kit", () => {
  localStorage.clear();
  render(<MemoryRouter initialEntries={["/dashboard"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <CreatorAppearance />
    <Link to="/creators/sample">Portfolio</Link>
    <Link to="/dashboard/settings/payment">Payment settings</Link>
  </MemoryRouter>);
  expect(document.body.dataset.creatorAppearance).toBe("dark");
  act(() => setCreatorAppearance("light"));
  expect(document.body.dataset.creatorAppearance).toBe("light");
  act(() => screen.getByText("Portfolio").click());
  expect(document.body.dataset.creatorAppearance).toBeUndefined();
  act(() => screen.getByText("Payment settings").click());
  expect(document.body.dataset.creatorAppearance).toBe("light");
  localStorage.clear();
});
