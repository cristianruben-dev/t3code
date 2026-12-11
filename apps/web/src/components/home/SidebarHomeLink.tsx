import { Link, useLocation } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import { HouseIcon, OrbitIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { useSidebarMobile } from "../ui/sidebar";
import { useNeedsYouCount } from "./useHomeSections";

function SidebarPageLink(props: {
  readonly to: "/home" | "/galaxy";
  readonly icon: ReactNode;
  readonly children: ReactNode;
  readonly end?: ReactNode;
}) {
  const { to } = props;
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const current = useLocation({ select: (location) => location.pathname === to });
  return (
    <Link
      to={to}
      aria-current={current ? "page" : undefined}
      data-sidebar-home
      onClick={() => {
        if (isMobile) setOpenMobile(false);
      }}
      className={cn(
        "flex h-8 items-center gap-2 rounded-md ps-2 pe-2.5 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        current
          ? "bg-sidebar-row-active text-sidebar-foreground"
          : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
      )}
    >
      {props.icon}
      <span className="min-w-0 flex-1 truncate">{props.children}</span>
      {props.end}
    </Link>
  );
}

export function SidebarHomeLink() {
  const gt = useGT();
  const waiting = useNeedsYouCount();
  return (
    <SidebarPageLink
      to="/home"
      icon={<HouseIcon className="size-4 shrink-0" />}
      end={
        waiting > 0 ? (
          <span
            className="text-primary tabular-nums"
            aria-label={gt`${plural(
              { waiting },
              {
                one: part`${{ waiting }} thread needs you`,
                other: part`${{ waiting }} threads need you`,
              },
            )}`}
          >
            {waiting}
          </span>
        ) : null
      }
    >
      <T context="the home screen">Home</T>
    </SidebarPageLink>
  );
}

export function SidebarGalaxyLink() {
  return (
    <SidebarPageLink to="/galaxy" icon={<OrbitIcon className="size-4 shrink-0" />}>
      <T context="the page that shows agents as planets">Galaxy</T>
    </SidebarPageLink>
  );
}
