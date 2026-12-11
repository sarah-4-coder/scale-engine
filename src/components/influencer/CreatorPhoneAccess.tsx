import { StudioDialog } from "@/components/influencer/StudioDialog";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
let promptEvent: InstallPrompt | null = null;
window.addEventListener("beforeinstallprompt", event => {
  if (!document.querySelector('link[rel="manifest"][href="/manifest.webmanifest"]')) return;
  event.preventDefault();
  promptEvent = event as InstallPrompt;
});
window.addEventListener("appinstalled", () => { promptEvent = null; });

async function pilot(action: string, subscription?: PushSubscription) {
  const { data, error } = await supabase.functions.invoke("creator-notification-pilot", { body: { action, subscription: subscription?.toJSON() } });
  if (error) {
    const code = error.context instanceof Response ? error.context.status : null;
    if (code === 400) throw new Error("Dotfluence could not register alerts from this browser. Try Safari on iPhone or Chrome on Android.");
    if (code === 401) throw new Error("Sign in again to enable device alerts.");
    throw new Error("The notification service is unavailable. Try again shortly.");
  }
  return data as { enabled: boolean; publicKey?: string };
}
async function notificationRegistration(scope: string) {
  const registration = await navigator.serviceWorker.register("/creator-sw.js", { scope });
  if (registration.active) return registration;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) throw new Error("The notification worker could not start.");
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error("Notification setup timed out. Reopen Dotfluence and try again.")), 8000);
    function finish(error?: Error) {
      window.clearTimeout(timeout);
      worker!.removeEventListener("statechange", check);
      if (error) reject(error);
      else resolve();
    }
    function check() {
      if (worker!.state === "activated") finish();
      if (worker!.state === "redundant") finish(new Error("The notification worker stopped. Reload Dotfluence and try again."));
    }
    worker.addEventListener("statechange", check);
    check();
  });
  return registration;
}

const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function CreatorPhoneAccess({ userId, workspace = false, compact = false }: { userId: string; workspace?: boolean; compact?: boolean }) {
  const scope = workspace ? "/" : "/dashboard";
  const ownerKey = workspace ? "workspace-push-owner" : "creator-push-owner";
  const [installed, setInstalled] = useState(standalone);
  const [instructions, setInstructions] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const status = useQuery({ queryKey: ["creator-phone-pilot", userId], queryFn: () => pilot("status"), staleTime: 300000 });
  useEffect(() => {
    const done = () => setInstalled(true);
    window.addEventListener("appinstalled", done);
    if (supported) navigator.serviceWorker.getRegistration(scope).then(async reg => {
      setSubscribed(!!await reg?.pushManager.getSubscription() && localStorage.getItem(ownerKey) === userId);
    }).catch(() => {});
    return () => window.removeEventListener("appinstalled", done);
  }, [supported, userId, scope, ownerKey]);
  const promptKey = "creator-mobile-onboarding:" + userId + ":" + (installed ? "alerts" : "install");
  useEffect(() => {
    if (workspace || !matchMedia("(pointer: coarse)").matches || localStorage.getItem(promptKey)) return;
    if (!status.isFetched && installed) return;
    if (installed && (!status.data?.enabled || !supported || Notification.permission !== "default")) { setPromptOpen(false); return; }
    setPromptOpen(true);
  }, [installed, promptKey, status.data?.enabled, status.isFetched, supported, workspace]);
  function closePrompt() {
    localStorage.setItem(promptKey, "seen");
    setPromptOpen(false);
  }
  async function install() {
    if (!promptEvent) return setInstructions(true);
    const event = promptEvent;
    promptEvent = null;
    try { await event.prompt(); await event.userChoice; } catch { setInstructions(true); }
  }
  async function togglePush() {
    setBusy(true);
    try {
      if (!subscribed && await Notification.requestPermission() !== "granted") {
        toast.error("Allow notifications in your browser or device settings to receive alerts."); return;
      }
      const reg = await notificationRegistration(scope);
      let sub = await reg.pushManager.getSubscription();
      if (subscribed) {
        if (sub) { await pilot("remove", sub); await sub.unsubscribe(); }
        localStorage.removeItem(ownerKey);
        setSubscribed(false);
      } else {
        const key = status.data?.publicKey;
        if (!key) throw new Error();
        const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
        if (!sub) {
          try {
            sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
          } catch {
            throw new Error("This browser could not reach its push service. If you are in a preview or in-app browser, open Dotfluence directly in Safari or Chrome.");
          }
        }
        if (!(await pilot("subscribe",sub)).enabled) throw new Error();
        localStorage.setItem(ownerKey,userId);
        setSubscribed(true);
      }
    } catch (error) { toast.error(error instanceof Error && error.message ? error.message : "Couldn’t update device alerts."); }
    finally { setBusy(false); }
  }
  if ((workspace || installed) && !status.data?.enabled && !status.isError) return null;
  return <>
  {compact ? <StudioDialog open={promptOpen} onOpenChange={open => { if (!open) closePrompt(); }}
    title={installed ? "Turn on campaign alerts" : "Add Dotfluence to your Home Screen"}
    description={installed ? "Get notified about offers, campaign decisions and payouts." : "Open your creator dashboard like an app. Your campaigns stay with your account."}>
    {instructions && !installed && <p className="studio-muted">{ios ? "In Safari, open Share and tap Add to Home Screen." : "Open the browser menu and choose Install app or Add to Home screen."}</p>}
    <div className="studio-dialog-actions">
      <Button className="studio-button" disabled={busy} onClick={async () => { if (installed) { await togglePush(); closePrompt(); } else await install(); }}>{installed ? "Allow alerts" : "Add to home screen"}</Button>
      <Button variant="secondary" className="studio-ghost" onClick={closePrompt}>Maybe later</Button>
    </div>
  </StudioDialog> :  <Dialog open={promptOpen} onOpenChange={open => { if (!open) closePrompt(); }}>
    <DialogContent className="creator-dialog w-[calc(100%-2rem)] rounded-xl">
      <DialogTitle>{installed ? "Turn on campaign alerts" : "Add Dotfluence to your Home Screen"}</DialogTitle>
      <DialogDescription>{installed ? "Get notified about offers, campaign decisions and payouts." : "Open your creator dashboard like an app. Your campaigns stay with your account."}</DialogDescription>
      {instructions && !installed && <p className="text-sm">{ios ? "In Safari, open Share and tap Add to Home Screen. Then open Dotfluence from its new icon." : "Open the browser menu and choose Install app or Add to Home screen."}</p>}
      <Button disabled={busy} onClick={async () => { if (installed) { await togglePush(); closePrompt(); } else await install(); }}>{installed ? "Allow alerts" : "Add to Home Screen"}</Button>
      <Button variant="ghost" onClick={closePrompt}>Maybe later</Button>
    </DialogContent>
  </Dialog>}
  <section className={compact ? "studio-phone-controls" : "mx-auto mt-6 max-w-7xl space-y-2 rounded-xl border bg-card p-3"}>
    {compact ? (!installed && <div className="studio-quick-row">
      <div><b>Add to home screen</b><p className="studio-muted">Open Dotfluence like an app</p></div>
      <Button variant="secondary" className="studio-ghost studio-small-button" onClick={install}>Add</Button>
    </div>) : <>
      {!workspace && <h2 className="font-semibold">Dotfluence on your phone</h2>}
      {!workspace && !installed && <>
        <p className="text-sm text-muted-foreground">Open your creator dashboard from your home screen. Sign in with the same account to see your campaigns.</p>
        <Button variant="outline" onClick={install}>Add to home screen</Button>
      </>}
    </>}
    {!workspace && instructions && !installed && <p role="status" className="text-sm">{ios ? "Open the Share menu, choose Add to Home Screen, then Add. If the option is missing, open this page in Safari." : "Open your browser menu and choose Install app or Add to Home Screen. If unavailable, try Chrome."}</p>}
    {status.isError && <Button variant="ghost" onClick={()=>void status.refetch()}>Retry notification settings</Button>}
    {status.data?.enabled && <div className="space-y-2 border-t pt-3"><h3 className="text-sm font-medium">Test notifications</h3>
      {ios && !installed ? <p className="text-sm">Use Share → Add to Home Screen, then open Dotfluence from that icon to enable notifications on iOS 16.4 or later.</p>
        : supported ? <Button variant="outline" onClick={togglePush} disabled={busy}>{busy ? "Saving…" : subscribed ? "Turn off device alerts" : "Enable device alerts"}</Button>
        : <p className="text-sm">This browser does not support device alerts.</p>}
    </div>}
  </section></>;
}
