import { SortableContext } from "@dnd-kit/sortable";
import { Fragment, type ReactNode } from "react";

import { attachSidebarTree } from "~/lib/sidebarTree";
import { cn } from "~/lib/utils";

import { isSidebarShelfItem, sidebarListItemId, type SidebarListItem } from "../Sidebar.logic";
import { SidebarDock, SidebarDockBody } from "../ui/sidebar";

export interface SidebarShelf {
  readonly id: "working" | "snoozed" | "settled";
  readonly header: ReactNode;
  /** A collapsed shelf can still list the open thread. */
  readonly rows: readonly ReactNode[];
}

const stationary = () => null;

/** The shelves below the thread list. Each header stays put, and its threads scroll under it. */
export function SidebarShelfDock(props: {
  readonly shelves: readonly SidebarShelf[];
  readonly items: readonly SidebarListItem[];
  readonly inert: boolean;
}) {
  const ids = props.items.filter(isSidebarShelfItem).map(sidebarListItemId);
  return (
    <SidebarDock>
      <div ref={attachSidebarTree} className="flex min-h-0 flex-col">
        <SortableContext items={ids} strategy={stationary}>
          {props.shelves.map((shelf) => (
            <Fragment key={shelf.id}>
              <ul role="presentation" className="shrink-0">
                {shelf.header}
              </ul>
              {shelf.rows.length > 0 ? (
                <SidebarDockBody>
                  <ul
                    role="presentation"
                    data-sidebar-thread-list
                    className={cn(
                      "relative flex flex-col gap-px pb-1",
                      props.inert && "**:pointer-events-none",
                    )}
                  >
                    {shelf.rows}
                  </ul>
                </SidebarDockBody>
              ) : null}
            </Fragment>
          ))}
        </SortableContext>
      </div>
    </SidebarDock>
  );
}
