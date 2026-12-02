"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "./Sidebar";
import MobileNav from "./MobileNav";
import RightSidebar from "./RightSidebar";
import CreatePostModal from "@/components/feed/CreatePostModal";

const VIP_CARD_KEY = "nayspera_vip_card";

function hasVipCard() {
  try {
    const card = JSON.parse(window.localStorage.getItem(VIP_CARD_KEY));
    return (
      card &&
      typeof card.username === "string" &&
      /^[a-z0-9_]{3,24}$/.test(card.username)
    );
  } catch {
    return false;
  }
}

export default function PlatformShell({ children }) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [authorizedPath, setAuthorizedPath] = useState(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (hasVipCard()) {
      setAuthorizedPath(pathname);
      return;
    }

    setAuthorizedPath(null);
    router.replace("/");
  }, [pathname, router]);

  if (authorizedPath !== pathname) {
    return (
      <main className="platform-access-check" role="status">
        <p>Checking your VIP access…</p>
        <p>
          Need to reserve your username? <Link href="/">Start here</Link>.
        </p>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar onCompose={() => setComposerOpen(true)} />
      <div className="main-area">
        <aside className="platform-preview-banner" aria-label="Pre-launch testing preview">
          ⚡ PRE-LAUNCH TESTING PREVIEW — You have unlocked early UI access! Note: Actions on
          this preview are saved locally in your browser for testing until official launch.
        </aside>
        <MobileNav onCompose={() => setComposerOpen(true)} />
        <div className="main-grid">
          <main className="page-main">{children}</main>
          <RightSidebar />
        </div>
      </div>
      <CreatePostModal open={composerOpen} onClose={() => setComposerOpen(false)} />
    </div>
  );
}
