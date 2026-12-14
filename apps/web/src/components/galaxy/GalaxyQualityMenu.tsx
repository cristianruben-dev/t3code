import { useGT } from "gt-react";
import { GaugeIcon } from "lucide-react";

import type { GalaxyQuality, GalaxyQualityReason } from "~/lib/agentGalaxy.quality";

import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../ui/menu";
import { useGalaxyQuality } from "./useGalaxyQuality";

export function useGalaxyQualityNames() {
  const gt = useGT();
  const names: Record<GalaxyQuality, string> = {
    saver: gt`Battery saver`,
    balanced: gt`Balanced`,
    high: gt`High`,
    ultra: gt`Ultra`,
  };
  const reasons: Record<GalaxyQualityReason, string> = {
    pluggedIn: gt`plugged in`,
    battery: gt`on battery`,
    lowBattery: gt`low battery`,
    unknown: gt`power unknown`,
    chosen: "",
  };
  return { names, reasons };
}

/** Picks how richly the galaxy draws; Auto follows the power source. */
export function GalaxyQualityMenu() {
  const gt = useGT();
  const { setting, setSetting, quality, reason } = useGalaxyQuality();
  const { names, reasons } = useGalaxyQualityNames();
  const label = gt`Galaxy quality`;
  return (
    <Menu>
      <MenuTrigger
        render={<Button size="icon-xs" variant="ghost-muted" aria-label={label} title={label} />}
      >
        <GaugeIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>{label}</MenuGroupLabel>
          <MenuRadioGroup
            value={setting}
            onValueChange={(value: typeof setting) => setSetting(value)}
          >
            <MenuRadioItem value="auto" closeOnClick>
              <span>
                {setting === "auto"
                  ? gt`Auto: ${{ quality: names[quality] }}, ${{ reason: reasons[reason] }}`
                  : gt`Auto`}
              </span>
            </MenuRadioItem>
            {(["ultra", "high", "balanced", "saver"] as const).map((option) => (
              <MenuRadioItem key={option} value={option} closeOnClick>
                <span>{names[option]}</span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
