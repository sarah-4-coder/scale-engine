export type CreatorCompletionProfile = {
  full_name?: string | null;
  instagram_handle?: string | null;
  phone_number?: string | null;
  niches?: string[] | null;
  profile_image_url?: string | null;
};

export const creatorProfileFields = {
  full_name: "Full name",
  instagram_handle: "Instagram handle",
  phone_number: "Phone number",
  niches: "Content niches",
  profile_image_url: "Profile photo",
} as const;

export function missingCreatorProfileFields(profile: CreatorCompletionProfile) {
  return (Object.keys(creatorProfileFields) as Array<keyof CreatorCompletionProfile>).filter(field => {
    const value = profile[field];
    return Array.isArray(value) ? !value.some(niche => niche.trim()) : !value?.trim();
  });
}
