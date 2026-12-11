import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { StudioDialog } from "./StudioDialog";

describe("StudioDialog", () => {
  it.each(["light", "dark"])("keeps portalled %s dialogs labelled and dismissible", theme => {
    document.body.dataset.creatorAppearance = theme;
    function TestDialog() {
      const [open, setOpen] = useState(true);
      return <StudioDialog open={open} onOpenChange={setOpen} title="Negotiate payout" description="Request a new amount.">
        <label className="studio-dialog-field">Requested amount<input type="number" /></label>
      </StudioDialog>;
    }

    try {
      const { container } = render(<TestDialog />);
      const dialog = screen.getByRole("dialog", { name: "Negotiate payout", description: "Request a new amount." });
      expect(document.body).toContainElement(dialog);
      expect(container).not.toContainElement(dialog);
      fireEvent.keyDown(dialog, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      delete document.body.dataset.creatorAppearance;
    }
  });
});
