import { supabase } from "@/integrations/supabase/client";

export async function signOutCreator() {
  if ("serviceWorker" in navigator && localStorage.getItem("creator-push-owner")) {
    const registration = await navigator.serviceWorker.getRegistration("/dashboard").catch(() => undefined);
    const subscription = await registration?.pushManager?.getSubscription().catch(() => null);
    if (subscription) {
      await subscription.unsubscribe().catch(() => false);
      await supabase.functions.invoke("creator-notification-pilot", {
        body: { action: "remove", subscription: { endpoint: subscription.endpoint } },
      }).catch(() => {});
    }
    localStorage.removeItem("creator-push-owner");
  }
  await supabase.auth.signOut({ scope: "local" });
  window.location.replace("https://dotfluence.in");
}
