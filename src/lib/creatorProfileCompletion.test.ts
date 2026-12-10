import { expect, it } from "vitest";
import { missingCreatorProfileFields } from "./creatorProfileCompletion";

it("reports the missing contact and photo and clears them when saved", () => {
  const profile = { full_name: "Creator", instagram_handle: "creator", niches: ["Travel"], phone_number: " " };
  expect(missingCreatorProfileFields(profile)).toEqual(["phone_number", "profile_image_url"]);
  expect(missingCreatorProfileFields({ ...profile, phone_number: "1234567890", profile_image_url: "/photo.png" })).toEqual([]);
});

it("rejects a list containing only blank niches", () => {
  expect(missingCreatorProfileFields({ full_name: "Creator", instagram_handle: "creator", phone_number: "1234567890", profile_image_url: "/photo.png", niches: [" "] })).toEqual(["niches"]);
});
