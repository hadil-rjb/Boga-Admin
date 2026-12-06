"use client";
import { ReactNode } from "react";
import Icon from "../Icon";
import { IconBtn } from "../ui";

/**
 * The one top bar of every workspace: menu (under lg), title and subtitle, then
 * the workspace's own controls, the theme toggle, and the page's actions (primary last).
 * slots: the Social Media studio renders its title and controls itself, into the ids it is given.
 */
export default function PageHeader({ title, sub, extras, actions, onMenu, onTheme, slots, className = "" }: {
  title?: ReactNode; sub?: ReactNode; extras?: ReactNode; actions?: ReactNode;
  onMenu: () => void; onTheme: () => void; slots?: boolean; className?: string;
}) {
  return (
    // under lg (sidebar hidden): menu and actions on one row, the title below on its own full row
    <header id={slots ? "top" : undefined} className={`flex flex-wrap items-center gap-3 px-8 py-5 max-[1024px]:px-5 max-sm:gap-2 max-sm:px-4 max-sm:py-4 ${className}`}>
      <IconBtn title="Menu" aria-label="Menu" onClick={onMenu} className="lg:hidden"><Icon k="menu" /></IconBtn>
      <div className="min-w-0 flex-1 max-lg:order-last max-lg:basis-full">
        {slots ? <><h1 id="topTitle" className="font-jakarta text-xl font-semibold leading-[1.4] max-sm:text-lg" /><p id="topSub" className="text-sm text-text-2 empty:hidden" /></>
          : <><h1 className="font-jakarta text-xl font-semibold leading-[1.4] max-sm:text-lg">{title}</h1>{sub && <p className="text-sm text-text-2">{sub}</p>}</>}
      </div>
      {slots ? <div id="topExtras" className="flex items-center gap-3 empty:hidden max-lg:ml-auto max-sm:gap-2" /> : extras}
      <IconBtn title="Toggle theme" aria-label="Toggle theme" onClick={onTheme}><Icon k="sun" className="hidden dark:block" /><Icon k="moon" className="dark:hidden" /></IconBtn>
      {slots ? <div id="topActions" className="flex flex-wrap items-center gap-3 empty:hidden max-sm:gap-2" /> : actions}
    </header>
  );
}
