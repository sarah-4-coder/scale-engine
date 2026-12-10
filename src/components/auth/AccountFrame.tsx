import type { ReactNode } from "react";
import "./AccountFrame.css";

type AccountRole = "creator" | "brand" | "agency";

const artwork = {
  creator: ["Creator studio", "Your creative", "space."],
  brand: ["Brand workspace", "Your brand", "in focus."],
  agency: ["Agency workspace", "Your client", "portfolio."],
};

export function AccountFrame({ role, children, setup = false }: {
  role: AccountRole;
  children: ReactNode;
  setup?: boolean;
}) {
  const [label, lead, ending] = artwork[role];
  return (
    <div className="account-frame" data-role={role} data-setup={setup}>
      <aside className="account-art" aria-hidden="true">
        <span className="account-wordmark">dotfluence<span>.</span></span>
        <div className="account-orb" />
        <div className="account-caption"><small>{label}</small><strong>{lead}<br /><i>{ending}</i></strong></div>
      </aside>
      <div className="account-form">{children}</div>
    </div>
  );
}
