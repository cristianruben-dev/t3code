import { useGT } from "gt-react";

import { GALAXY_QUALITIES } from "~/lib/agentGalaxy.quality";

import { useGalaxyQualityNames } from "../galaxy/GalaxyQualityMenu";
import { useGalaxyQuality } from "../galaxy/useGalaxyQuality";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

export function GalaxyQualitySettingsRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const { setting, setSetting, quality, reason } = useGalaxyQuality();
  const { names, reasons } = useGalaxyQualityNames();
  const auto = gt`Auto: ${{ quality: names[quality] }}, ${{ reason: reasons[reason] }}`;
  return (
    <SettingsRow
      {...searchableSetting("galaxy-quality")}
      description={gt`Auto draws the galaxy at its best while plugged in and saves battery as it runs low.`}
      resetAction={
        setting === "auto" ? null : (
          <SettingResetButton
            ariaLabel={gt`Reset galaxy quality to default`}
            onClick={() => setSetting("auto")}
          />
        )
      }
      control={
        <Select
          value={setting}
          onValueChange={(value) => {
            if (value === "auto" || GALAXY_QUALITIES.some((option) => option === value)) {
              setSetting(value as typeof setting);
            }
          }}
        >
          <SelectTrigger size="sm" className="w-full sm:w-56" aria-label={gt`Galaxy quality`}>
            <SelectValue>{setting === "auto" ? auto : names[setting]}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            <SelectItem hideIndicator value="auto">
              {auto}
            </SelectItem>
            {GALAXY_QUALITIES.toReversed().map((option) => (
              <SelectItem hideIndicator key={option} value={option}>
                {names[option]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
