"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  CalendarDays,
  Clock3,
  FileText,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { getCourseColor } from "@/lib/courseColors";
import { formatYMD } from "@/lib/dates";
import type { CourseColorKey } from "@/lib/schedule/types";

// Adaptive navigation shell (Figma R2/R3/T1/D1/D2):
// - < md: fixed bottom tab bar (64px + safe-area), active primary-surface pill
// - md–lg: fixed 76px left icon rail (PD mark, 4 tabs, settings at bottom)
// - >= lg: fixed 232px sidebar (PD + PlanDulu wordmark, + New brief CTA,
//   nav links, ACTIVE PLANS cards with due date & percent, user footer pill)
// Flow screens (/start, /review) hide the mobile bar & tablet rail; on
// desktop (D2), /start keeps the sidebar while /review stays focused.

export interface ShellPlan {
  id: string;
  title: string;
  /** Earliest deliverable due date, "YYYY-MM-DD" or null. */
  dueDate: string | null;
  /** Overall done-hours percentage (0–100). */
  percent: number;
  /** Assigned calendar color key. */
  color?: CourseColorKey;
}

interface NavTab {
  href: string;
  label: string;
  icon: ReactNode;
  isActive: (pathname: string) => boolean;
}

const TABS: NavTab[] = [
  {
    href: "/",
    label: "Now",
    icon: <Clock3 size={20} strokeWidth={1.75} aria-hidden />,
    isActive: (pathname) => pathname === "/",
  },
  {
    href: "/week",
    label: "Week",
    icon: <CalendarDays size={20} strokeWidth={1.75} aria-hidden />,
    isActive: (pathname) =>
      pathname.startsWith("/week") ||
      pathname === "/plan" ||
      pathname.startsWith("/timetable"),
  },
  {
    href: "/start",
    label: "Brief",
    icon: <FileText size={20} strokeWidth={1.75} aria-hidden />,
    isActive: (pathname) =>
      pathname.startsWith("/start") || pathname.startsWith("/review"),
  },
  {
    href: "/settings",
    label: "Settings",
    icon: <SlidersHorizontal size={20} strokeWidth={1.75} aria-hidden />,
    isActive: (pathname) => pathname.startsWith("/settings"),
  },
];

function activeTabFor(pathname: string): NavTab {
  return TABS.find((t) => t.isActive(pathname)) ?? TABS[0];
}

// ---------------------------------------------------------------------------
// Mobile bottom tab bar (< md)
// ---------------------------------------------------------------------------

function BottomTabBar({
  hidden,
  pathname,
}: {
  hidden: boolean;
  pathname: string;
}) {
  const active = activeTabFor(pathname);
  if (hidden) return null;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto flex w-full max-w-md items-stretch">
        {TABS.map((tab) => {
          const isActive = tab.href === active.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 py-1.5 transition-[color,transform] duration-[150ms] active:scale-[0.96]",
                isActive ? "text-primary" : "text-faint hover:text-deep-navy",
              )}
            >
              <span
                /* Keyed by activation so the pop replays on every switch. */
                key={isActive ? "on" : "off"}
                className={cn(
                  "flex h-7 w-12 items-center justify-center rounded-[10px] border-2 transition-[background-color,border-color] duration-[150ms]",
                  isActive && "pd-tab-pop border-secondary bg-primary-surface",
                  !isActive && "border-transparent",
                )}
              >
                {tab.icon}
              </span>
              <span
                className={cn(
                  "text-[10px] leading-none",
                  isActive
                    ? "font-semibold text-primary"
                    : "font-medium text-muted",
                )}
              >
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Tablet icon rail (md–lg, 76px, T1)
// ---------------------------------------------------------------------------

function TabletRail(props: { hidden: boolean; pathname: string }) {
  const { hidden, pathname } = props;
  const active = activeTabFor(pathname);
  if (hidden) return null;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-40 hidden w-[76px] flex-col items-center border-r border-line bg-surface py-5 md:flex lg:hidden"
    >
      <Link
        href="/"
        aria-label="PlanDulu home"
        className="flex h-10 w-10 shrink-0 items-center justify-center transition-transform active:scale-[0.96]"
      >
        <Image
          src="/plandulu-logo.svg"
          alt="PlanDulu logo"
          width={40}
          height={40}
          unoptimized
        />
      </Link>
      <div className="mt-8 flex flex-col items-center gap-3">
        {TABS.map((tab) => {
          const isActive = tab.href === active.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-12 w-[56px] flex-col items-center justify-center gap-1 rounded-[12px] border-2 py-1.5 transition-[background-color,border-color,color,transform] duration-[150ms] active:scale-[0.96]",
                isActive
                  ? "border-secondary bg-primary-surface text-primary-ink"
                  : "border-transparent text-faint hover:bg-background hover:text-deep-navy",
              )}
            >
              <span
                /* Keyed by activation so the pop replays on every switch. */
                key={isActive ? "on" : "off"}
                className={isActive ? "pd-tab-pop" : undefined}
              >
                {tab.icon}
              </span>
              <span
                className={cn(
                  "text-[9.5px] leading-none",
                  isActive
                    ? "font-semibold text-primary"
                    : "font-medium text-muted",
                )}
              >
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
      {/* Settings shortcut at the bottom of the rail */}
      <Link
        href="/settings"
        aria-label="Settings"
        className="mt-auto flex h-12 w-[56px] flex-col items-center justify-center rounded-[8px] text-faint transition-[background-color,color,transform] duration-[150ms] hover:bg-background hover:text-deep-navy active:scale-[0.96]"
      >
        <SlidersHorizontal size={22} strokeWidth={1.5} aria-hidden />
        <span className="text-[9.5px] leading-none font-medium text-muted">
          Settings
        </span>
      </Link>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Desktop sidebar (>= lg, 232px, D1 & D2)
// ---------------------------------------------------------------------------

function DesktopSidebar(props: {
  hidden: boolean;
  pathname: string;
  plans: ShellPlan[];
  userName: string;
}) {
  const { hidden, pathname, plans, userName } = props;
  if (hidden) return null;

  const desktopNav = [
    {
      href: "/",
      label: "Today (Now)",
      icon: <Clock3 size={18} strokeWidth={1.75} aria-hidden />,
      isActive: (p: string) => p === "/",
    },
    {
      href: "/week",
      label: "Week Canvas",
      icon: <CalendarDays size={18} strokeWidth={1.75} aria-hidden />,
      isActive: (p: string) =>
        p.startsWith("/week") || p.startsWith("/timetable"),
    },
    {
      href: "/plan",
      label: "Plans & Rubrics",
      icon: <FileText size={18} strokeWidth={1.75} aria-hidden />,
      isActive: (p: string) => p === "/plan",
    },
    {
      href: "/settings",
      label: "Settings",
      icon: <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden />,
      isActive: (p: string) => p.startsWith("/settings"),
    },
  ];

  return (
    <nav
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-40 hidden w-[232px] flex-col border-r border-line bg-surface px-5 py-5 lg:flex"
    >
      <Link href="/" className="flex items-center gap-2.5">
        <Image
          src="/plandulu-logo.svg"
          alt="PlanDulu logo"
          width={34}
          height={34}
          unoptimized
        />
        <span className="text-[20px] leading-[24px] font-bold tracking-[-0.02em] tracking-tight text-deep-navy">
          PlanDulu
        </span>
      </Link>

      <Link
        href="/start"
        className={cn(
          "mt-5 flex h-[42px] items-center justify-center gap-1.5 btn-pandan text-[13.5px]",
          pathname.startsWith("/start") && "ring-2 ring-primary ring-offset-2",
        )}
      >
        <Plus size={16} strokeWidth={2.2} aria-hidden />
        New brief
      </Link>

      <div className="mt-5 flex flex-col gap-1">
        {desktopNav.map((item) => {
          const isActive = item.isActive(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2.5 rounded-[12px] border-2 px-3 text-[13.5px] transition-[background-color,border-color,color,transform] duration-[150ms] active:scale-[0.96]",
                isActive
                  ? "border-secondary bg-primary-surface font-extrabold text-primary-ink"
                  : "border-transparent font-medium text-muted hover:bg-background hover:text-deep-navy",
              )}
            >
              <span className={isActive ? "text-primary" : "text-muted"}>
                {item.icon}
              </span>
              {item.label}
            </Link>
          );
        })}
      </div>

      {plans.length > 0 ? (
        <div className="mt-6 flex min-h-0 flex-1 flex-col">
          <p className="px-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-faint">
            Active plans
          </p>
          <div className="mt-2 flex flex-col gap-1.5 overflow-y-auto pr-0.5">
            {plans.slice(0, 5).map((p) => {
              const tone = getCourseColor(p.color);
              return (
                <Link
                  key={p.id}
                  href={`/plan?id=${p.id}`}
                  className="flex min-h-11 flex-col justify-center gap-0.5 rounded-[8px] border border-secondary/75 bg-background px-3 py-2 transition-[background-color,border-color,transform] duration-[150ms] hover:border-primary/40 hover:bg-primary-surface/50 active:scale-[0.98]"
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: tone.bar }}
                    />
                    <span className="truncate text-[13px] font-semibold text-deep-navy">
                      {p.title}
                    </span>
                  </span>
                  <span className="font-mono text-[10.5px] tabular text-muted">
                    {p.dueDate ? `Due ${formatYMD(p.dueDate)}` : "No due date"}{" "}
                    · {p.percent}%
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      <Link
        href="/settings"
        aria-label="Your profile and settings"
        className="mt-auto flex items-center gap-2.5 rounded-[12px] bg-background p-3 transition-colors hover:bg-primary-surface/60"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white"
        >
          {userName.trim().slice(0, 1).toUpperCase() || "S"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-deep-navy">
            {userName}
          </p>
          <p className="font-mono text-[10px] tabular text-muted">
            MYT · UTC+8
          </p>
        </div>
      </Link>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Shell wrapper
// ---------------------------------------------------------------------------

export default function AppShell(props: {
  plans: ShellPlan[];
  userName?: string;
  children: ReactNode;
}) {
  const { plans, userName = "Student", children } = props;
  const pathname = usePathname();
  const isStart = pathname.startsWith("/start");
  const isReview = pathname.startsWith("/review");
  const mobileFlowHidden = isStart || isReview;
  // D2 keeps the desktop sidebar on /start; /review stays full-focus.
  const desktopFlowHidden = isReview;

  return (
    <>
      <BottomTabBar hidden={mobileFlowHidden} pathname={pathname} />
      <TabletRail hidden={mobileFlowHidden} pathname={pathname} />
      <DesktopSidebar
        hidden={desktopFlowHidden}
        pathname={pathname}
        plans={plans}
        userName={userName}
      />
      <div
        className={cn(
          !mobileFlowHidden && "md:pl-[76px]",
          !desktopFlowHidden && "lg:pl-[232px]",
          desktopFlowHidden && "lg:pl-0",
        )}
      >
        {children}
      </div>
    </>
  );
}
