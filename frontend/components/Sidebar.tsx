"use client";
import { usePathname, useRouter } from "next/navigation";
import Icon, { IconKey } from "./Icon";
import AppSidebar from "./shell/AppSidebar";

/** The Blog Admin's and Chatbot Admin's pages, in the shared sidebar */
const NAV: { label: string; icon: IconKey; href: string }[] = [
  { label: "Dashboard", icon: "grid", href: "/blog" },
  { label: "Articles", icon: "doc", href: "/blog/articles" },
  { label: "Portfolio", icon: "briefcase", href: "/blog/portfolio" },
  { label: "Calendar", icon: "cal", href: "/blog/calendar" },
  { label: "Search Console", icon: "search", href: "/blog/search" },
  { label: "Settings", icon: "settings", href: "/blog/settings" },
];
const BOT: { label: string; icon: IconKey; href: string }[] = [
  { label: "Overview", icon: "grid", href: "/bot/overview" },
  { label: "Conversations", icon: "chat", href: "/bot/conversations" },
  { label: "Knowledge base", icon: "book", href: "/bot/knowledge" },
  { label: "Settings", icon: "settings", href: "/bot/settings" },
];

export default function Sidebar({ open, onClose, user }: { open: boolean; onClose: () => void; user: { name: string; email: string; avatar?: string; role?: string } }) {
  const router = useRouter();
  const pathname = usePathname();
  const inBot = pathname.startsWith("/bot");
  const active = inBot ? pathname : "/blog" + (pathname.split("/")[2] ? "/" + pathname.split("/")[2] : "");
  const link = user.role === "link";
  const pages = inBot ? BOT : NAV.filter((n) => !link || n.href === "/blog/articles" || n.href === "/blog/calendar");
  const logout = () => { localStorage.removeItem("uxb.token"); router.replace("/login"); };
  return (
    <AppSidebar
      workspace={inBot ? "chatbot" : "blog"}
      items={pages.map((n) => ({ key: n.href, label: n.label, href: n.href, icon: <Icon k={n.icon} /> }))}
      active={active}
      user={user}
      hideAccount={link}
      account={[{ label: "Profile", icon: "user", href: "/blog/profile" }, { label: "Sign out", icon: "logout", onClick: logout, danger: true }]}
      open={open}
      onClose={onClose}
    />
  );
}
