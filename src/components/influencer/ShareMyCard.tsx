import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import html2canvas from "html2canvas";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ShareMyCard({ handle, fullName, location, profileImage }: {
  handle: string; fullName: string; location: string; profileImage?: string | null;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const url = new URL("/creators/" + encodeURIComponent(handle), window.location.origin);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url.href);
      toast.success("Link copied to clipboard!");
    } catch {
      toast.error("Could not copy your media kit link.");
    }
  }

  async function downloadCard() {
    if (!card.current || downloading) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(card.current, { backgroundColor: null, scale: 2, useCORS: true });
      const link = document.createElement("a");
      link.download = handle + "-dotfluence-card.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
      toast.success("Card downloaded!");
    } catch {
      toast.error("Could not download your card.");
    } finally {
      setDownloading(false);
    }
  }

  return <>
    <div className="studio-share-preview" ref={card}>
      <div className="studio-avatar">{profileImage ? <img src={profileImage} alt="" /> : <span aria-hidden="true">{initials}</span>}</div>
      <h2>@{handle}</h2>
      <p className="text-[13px]">Creator{location && " · " + location}</p>
      <span className="studio-chip">Work with me</span>
      <div className="studio-share-qr"><QRCodeSVG value={url.href} size={72} title="Scan to open the media kit" /></div>
      <div className="studio-share-url">{url.host + url.pathname}</div>
    </div>
    <div className="studio-dialog-actions">
      <Button className="studio-button" disabled={downloading} onClick={() => void downloadCard()}>{downloading ? "Downloading…" : "Download my card"}</Button>
      <Button variant="secondary" className="studio-ghost" aria-label="Copy media kit link" onClick={() => void copyLink()}><Copy size={16} /></Button>
    </div>
  </>;
}
