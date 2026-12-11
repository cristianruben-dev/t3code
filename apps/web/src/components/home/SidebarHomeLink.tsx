import { Link, useLocation } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import { HouseIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { useSidebarMobile } from "../ui/sidebar";
import { useNeedsYouCount } from "./useHomeSections";

export function SidebarHomeLink() {
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const current = useLocation({ select: (location) => location.pathname === "/home" });
  const gt = useGT();
  const waiting = useNeedsYouCount();
  return (
    <Link
      to="/home"
      aria-current={current ? "page" : undefined}
      data-sidebar-home
      onClick={() => {
        if (isMobile) setOpenMobile(false);
      }}
      className={cn(
        "flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        current
          ? "bg-sidebar-row-active text-sidebar-foreground"
          : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
      )}
    >
      <HouseIcon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        <T context="the home screen">Home</T>
      </span>
      {waiting > 0 ? (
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
      ) : null}
    </Link>
  );
}
