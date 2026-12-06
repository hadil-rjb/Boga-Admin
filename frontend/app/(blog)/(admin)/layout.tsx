"use client";
import { Suspense, useEffect, useState } from "react";
import ShareDialog from "@/components/ShareDialog";
import HistoryDrawer from "@/components/HistoryDrawer";
import { Pa } from "@/components/split";
import NotificationBell from "@/components/NotificationBell";
import { api } from "@/lib/api";
import OAuthResult from "@/components/OAuthResult";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/shell/PageHeader";
import { ArticleDrawerProvider } from "@/components/ArticleDrawerHost";
import Icon from "@/components/Icon";
import { IconBtn, btn } from "@/components/ui";
import { DataProvider, useData } from "@/lib/data";
import { FeedbackProvider } from "@/components/feedback";
import { toggleTheme } from "@/lib/theme";
import { usePathname, useRouter } from "next/navigation";
import { useArticleDrawer } from "@/components/ArticleDrawerHost";

const BT: Record<string, string> = { overview: "Chatbot Overview", conversations: "Conversations", knowledge: "Knowledge base", settings: "Chatbot Settings" };
const T: Record<string, [string, string]> = {
  "/articles": ["Articles", "Write, optimize and publish your blog content."],
  "/portfolio": ["Portfolio", "Manage the case studies shown on your portfolio."],
  "/calendar": ["Editorial Calendar", "Plan what goes live and when. Drag an article to another day to reschedule it."],
  "/search": ["Search Console", "How your whole website performs on Google."],
  "/settings": ["Settings", "Integrations and data."],
  "/profile": ["Profile", "Manage your account and notification preferences."],
};

function Shell({ children }: { children: React.ReactNode }) {
  const { user } = useData();
  const { openNewArticle } = useArticleDrawer();
  const router = useRouter();
  const link = user.role === "link";
  const [open, setOpen] = useState(false);
  const [share, setShare] = useState(false), [hist, setHist] = useState(false);
  const [viewers, setViewers] = useState<{ id: string; name: string; you?: boolean }[]>([]);
  // Présence en direct : ping toutes les 25 s (viewerId par onglet)
  useEffect(() => {
    let vid = "anon";
    try { vid = sessionStorage.getItem("uxb.v") || Math.random().toString(36).slice(2, 12); sessionStorage.setItem("uxb.v", vid); } catch {}
    const ping = () => api("/share/ping", { method: "POST", body: { viewerId: vid } }).then((r) => setViewers(r.viewers)).catch(() => {});
    ping(); const t = setInterval(ping, 25000);
    const vis = () => !document.hidden && ping(); document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, []);
  const pn = usePathname();
  // blog pages live under /blog (/blog, /blog/articles, …); the chatbot under /bot/<page>
  const inBot = /^\/bot(\/|$)/.test(pn);
  const path = inBot ? "/bot" : "/" + (pn.split("/")[2] || "");
  const workspacePage = pn.split("/")[2];
  const [h, sub] = inBot
    ? [BT[workspacePage] || "Chatbot Admin", "Chatbot Admin workspace."]
    : T[path] || [`Welcome back, ${user.name.split(" ")[0]}`, "Here’s how your content and SEO performance are doing."];
  const can = user.role === "admin" || user.role === "editor";
  const others = viewers.filter((v) => !v.you);
  useEffect(() => { if (link && !/^\/blog\/(articles|calendar)/.test(location.pathname)) router.replace("/blog/articles"); }, [link, router, path]);
  return (
    <div className="flex min-h-screen max-w-[100vw]">
      <Sidebar open={open} onClose={() => setOpen(false)} user={user} />
      <div className="w-full max-w-full flex-1 lg:ml-[272px]">
        <PageHeader
          title={h}
          sub={sub}
          onMenu={() => setOpen(true)}
          onTheme={toggleTheme}
          extras={<>
            <div className="flex -space-x-2 max-lg:ml-auto max-sm:hidden">{others.slice(0, 4).map((v) => <span key={v.id} title={`${v.name} · online now`}><Pa name={v.name} id={v.id} online size={32} /></span>)}{others.length > 4 && <span className="flex size-8 items-center justify-center rounded-full bg-pill text-xs">+{others.length - 4}</span>}</div>
            {!link && <IconBtn title="Version history" onClick={() => setHist(true)} className="max-sm:ml-auto"><Icon k="history" /></IconBtn>}
            {!link && <button onClick={() => setShare(true)} className={btn("secondary")}><Icon k="users" /><span className="max-sm:hidden">Share</span></button>}
          </>}
          actions={<>
            {!link && <NotificationBell />}
            {can && !inBot && path === "/portfolio" && <button onClick={() => router.push("/blog/portfolio?new=1")} className={btn("primary")} aria-label="New Case Study"><Icon k="plus" /><span className="max-sm:hidden">New Case Study</span></button>}
            {can && !inBot && path !== "/portfolio" && <button onClick={() => openNewArticle()} className={btn("primary")} aria-label="New Article"><Icon k="plus" /><span className="max-sm:hidden">New Article</span></button>}
          </>}
        />
        <Suspense><OAuthResult /></Suspense>
        {share && <ShareDialog onClose={() => setShare(false)} />}
        {hist && <HistoryDrawer onClose={() => setHist(false)} />}
        {children}
      </div>
    </div>
  );
}
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <DataProvider><FeedbackProvider><ArticleDrawerProvider><Shell>{children}</Shell></ArticleDrawerProvider></FeedbackProvider></DataProvider>;
}
