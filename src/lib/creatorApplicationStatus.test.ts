import { describe, expect, it } from "vitest";
import { creatorApplicationGroup, creatorApplicationStatus } from "./creatorApplicationStatus";

const active = { status: "active" };
const archived = { status: "archived" };

describe("creatorApplicationStatus", () => {
  it("shows paid when the payout was settled even if the row still says completed", () => {
    expect(creatorApplicationStatus({ status: "completed", funding_status: "settled", campaigns: active })).toBe("paid");
  });
  it("marks unfinished applications on a removed campaign as closed", () => {
    expect(creatorApplicationStatus({ status: "applied", campaigns: archived })).toBe("campaign_closed");
    expect(creatorApplicationStatus({ status: "accepted", campaigns: archived })).toBe("campaign_closed");
  });
  it("keeps finished work as completed or paid after the campaign is removed", () => {
    expect(creatorApplicationStatus({ status: "completed", campaigns: archived })).toBe("completed");
    expect(creatorApplicationStatus({ status: "paid", campaigns: archived })).toBe("paid");
  });
});

describe("creatorApplicationGroup", () => {
  it("sorts applications into the right section", () => {
    expect(creatorApplicationGroup({ status: "applied", campaigns: archived }, false)).toBe("closed");
    expect(creatorApplicationGroup({ status: "applied", campaigns: active }, false)).toBe("waiting");
    expect(creatorApplicationGroup({ status: "shortlisted", campaigns: active }, true)).toBe("action");
    expect(creatorApplicationGroup({ status: "completed", funding_status: "settled", campaigns: active }, false)).toBe("done");
  });
});
