import type { QueryClient } from "@tanstack/react-query";

type ProfileStatus = { completed: boolean; isMagicLink: boolean };

export const profileStatusKey = (userId?: string) => ["profileStatus", userId] as const;

// Publish the confirmed write before navigation mounts the dashboard guard.
export async function markProfileCompleted(client: QueryClient, userId: string) {
  const key = profileStatusKey(userId);
  await client.cancelQueries({ queryKey: key, exact: true });
  client.setQueryData<ProfileStatus>(key, previous => ({
    completed: true,
    isMagicLink: previous?.isMagicLink ?? false,
  }));
}
