import { useGT } from "gt-react";
import { PictureInPicture2Icon } from "lucide-react";

import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import {
  closeMiniGalaxy,
  openMiniGalaxy,
  supportsMiniGalaxy,
  useMiniGalaxyOpen,
} from "./miniGalaxy";

/** Floats the galaxy in a small window over other apps. */
export function MiniGalaxyButton() {
  const gt = useGT();
  const open = useMiniGalaxyOpen();
  if (!supportsMiniGalaxy()) return null;
  const label = gt`Float over other apps`;
  const toggle = () => {
    if (open) {
      closeMiniGalaxy();
      return;
    }
    void openMiniGalaxy().catch(() =>
      toastManager.add({ type: "warning", title: gt`The galaxy could not float` }),
    );
  };
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={label}
          aria-pressed={open}
          onClick={toggle}
        />
      }
    >
      <PictureInPicture2Icon aria-hidden />
    </SharedTooltipTrigger>
  );
}
