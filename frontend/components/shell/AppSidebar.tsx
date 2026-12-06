"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import Icon, { IconKey } from "../Icon";
import { Avatar } from "../split";

/**
 * The one sidebar of every workspace (Blog Admin, Chatbot Admin, Social Media Admin):
 * logo and workspace switcher, the workspace's pages, an optional footer block and the account menu.
 * Each workspace only passes its pages and account entries.
 */
export type WorkspaceKey = "blog" | "chatbot" | "social";
export type NavItem = { key: string; label: string; href: string; icon: ReactNode; badge?: number; badgeLabel?: string; tag?: string };
export type AccountItem = { label: string; icon: IconKey; href?: string; act?: string; onClick?: () => void; danger?: boolean };

export const WORKSPACES: { key: WorkspaceKey; name: string; sub: string; icon: IconKey; href: string; soon?: boolean }[] = [
  { key: "blog", name: "Blog Admin", sub: "Content & Articles", icon: "doc", href: "/blog" },
  { key: "chatbot", name: "Chatbot Admin", sub: "AI & Conversations", icon: "chat", href: "/bot/overview", soon: true },
  { key: "social", name: "Social Media Admin", sub: "Social & Publishing", icon: "globe", href: "/social-media" },
];

/** A link that stays in the page when it only changes the hash (the studio routes with #/page) */
const Go = ({ href, className, onClick, children, ...rest }: { href: string; className?: string; onClick?: () => void; children: ReactNode; [k: string]: unknown }) =>
  href.startsWith("#") ? <a href={href} className={className} onClick={onClick} {...rest}>{children}</a> : <Link href={href} className={className} onClick={onClick} {...rest}>{children}</Link>;

export default function AppSidebar({ workspace, items, active, navId, footer, user, account, hideAccount, open, onClose }: {
  workspace: WorkspaceKey; items: NavItem[]; active: string; navId?: string; footer?: ReactNode;
  user: { name: string; email: string; avatar?: string }; account: AccountItem[]; hideAccount?: boolean;
  open: boolean; onClose: () => void;
}) {
  const router = useRouter();
  const [wsOpen, setWsOpen] = useState(false);
  const [accOpen, setAccOpen] = useState(false);
  const ws = WORKSPACES.find((w) => w.key === workspace)!;
  // Escape and a click elsewhere close the menus
  useEffect(() => {
    if (!wsOpen && !accOpen) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setWsOpen(false); setAccOpen(false); } };
    const c = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-sb-menu]")) { setWsOpen(false); setAccOpen(false); } };
    addEventListener("keydown", k); addEventListener("mousedown", c);
    return () => { removeEventListener("keydown", k); removeEventListener("mousedown", c); };
  }, [wsOpen, accOpen]);
  const menuItem = "flex w-full cursor-pointer items-center gap-2 rounded-8 p-2 text-left text-sm hover:bg-pill";

  return (
    <>
      {open && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={onClose} />}
      <aside className={`fixed left-0 top-0 z-30 flex h-screen w-[272px] flex-col overscroll-contain border-r border-border bg-surface text-text-1 transition-transform duration-[250ms] ease-in-out max-lg:-translate-x-full ${open ? "max-lg:translate-x-0 max-lg:shadow-[20px_0_40px_rgba(0,0,0,.25)]" : ""}`}>
        <div className="relative border-b border-border-soft p-4" data-sb-menu>
          <button onClick={() => setWsOpen(!wsOpen)} aria-expanded={wsOpen} className="flex w-full cursor-pointer items-center gap-3 text-left">
            <span className="flex size-9 shrink-0 overflow-hidden rounded-10"><Image src="/logo.png" alt="Boğa Logo" width={36} height={36} className="size-full object-cover" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Boğa</span><span className="block truncate text-xs text-text-2">{ws.name}</span></span>
            <Icon k="chevD" size={16} className={`text-text-2 transition-transform ${wsOpen ? "rotate-180" : ""}`} />
          </button>
          {wsOpen && (
            <div className="absolute inset-x-3 top-full z-40 mt-2 overflow-hidden rounded-12 border border-border bg-surface p-1.5 shadow-[0_12px_32px_rgba(15,23,42,.16),0_2px_8px_rgba(15,23,42,.08)]">
              <div className="px-2 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.05em] text-text-3">Switch workspace</div>
              {WORKSPACES.map((w) => {
                const on = w.key === workspace;
                return (
                  <button key={w.key} onClick={() => { setWsOpen(false); onClose(); if (!on) router.push(w.href); }} className={`group flex w-full cursor-pointer items-center gap-2 rounded-8 p-1.5 text-left outline-none transition-colors hover:bg-pill focus-visible:bg-pill focus-visible:ring-1 focus-visible:ring-accent/40 ${on ? "bg-accent/[.07]" : ""}`}>
                    <span className={`flex size-8 shrink-0 items-center justify-center rounded-8 ${on ? "bg-accent text-white" : "bg-pill text-text-1 group-hover:bg-surface"}`}><Icon k={w.icon} size={16} /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-medium leading-4">{w.name}</span><small className="block truncate text-[10px] leading-4 text-text-2">{w.sub}</small></span>
                    {w.soon ? <span className="shrink-0 rounded-full bg-accent/[.08] px-1.5 py-0.5 text-[9px] font-semibold leading-3 text-accent">Soon</span> : on ? <Icon k="check" size={14} className="shrink-0 text-accent" /> : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <nav id={navId} className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {items.map((n) => {
            const on = n.key === active;
            return (
              <Go key={n.key} href={n.href} onClick={onClose} data-k={n.key} aria-current={on ? "page" : undefined}
                className={`flex items-center gap-2 rounded-8 px-3 py-2 text-sm font-medium tracking-[-0.02em] no-underline [&_svg]:size-5 [&_svg]:shrink-0 ${on ? "bg-pill text-text-1" : "text-text-2 hover:bg-pill"}`}>
                {n.icon}<span className="min-w-0 flex-1 truncate">{n.label}</span>
                {n.badge ? <em title={n.badgeLabel} className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold not-italic text-white"><span aria-hidden>{n.badge > 99 ? "99+" : n.badge}</span><span className="sr-only">, {n.badgeLabel}</span></em>
                  : n.tag ? <span className="rounded-full bg-accent/[.08] px-[7px] py-px text-[10px] font-semibold text-accent">{n.tag}</span> : null}
              </Go>
            );
          })}
        </nav>

        {footer}

        <div className={`relative border-t border-border-soft p-3 ${hideAccount ? "hidden" : ""}`} data-sb-menu>
          {accOpen && (
            <div className="absolute inset-x-3 bottom-full z-40 mb-2 rounded-12 border border-border bg-surface p-2 shadow-xs">
              <div className="flex items-center gap-2.5 p-2">
                <Avatar name={user.name} src={user.avatar} size={36} />
                <div className="min-w-0"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-text-2">{user.email}</p></div>
              </div>
              {account.map((a, i) => {
                const cls = `${menuItem} ${a.danger ? "text-negative" : "text-text-1"}`;
                const body = <><Icon k={a.icon} size={18} />{a.label}</>;
                const close = () => { setAccOpen(false); onClose(); a.onClick?.(); };
                return (
                  <div key={a.label}>
                    {(i === 0 || a.danger) && <div className="my-1 h-px bg-border-soft" />}
                    {a.href ? <Go href={a.href} onClick={close} className={cls} data-act={a.act}>{body}</Go>
                      : <button type="button" onClick={close} className={cls} data-act={a.act}>{body}</button>}
                  </div>
                );
              })}
            </div>
          )}
          <button onClick={() => setAccOpen(!accOpen)} aria-expanded={accOpen} className="flex w-full cursor-pointer items-center gap-2.5 rounded-10 p-2 text-left hover:bg-pill">
            <Avatar name={user.name} src={user.avatar} size={36} />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-text-2">{user.email}</p></div>
            <Icon k="chevD" size={16} className="text-text-2" />
          </button>
        </div>
      </aside>
    </>
  );
}
