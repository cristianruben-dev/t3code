import { Radio } from "@base-ui/react/radio";
import type { ReactNode } from "react";

import { RadioGroup } from "../ui/radio-group";

/** Equal tiles, four to a row at most; a narrow row fits fewer. */
export const OPTION_CARD_GRID = {
  gridTemplateColumns: "repeat(auto-fill, minmax(max(8.5rem, calc((100% - 2.25rem) / 4)), 1fr))",
};

/** A setting whose choices are drawn. `Sketch` parts take their colors from `SKETCH`. */
export function SettingOptionCards<Value extends string>(props: {
  readonly label: string;
  readonly value: Value;
  readonly onChange: (value: Value) => void;
  readonly options: ReadonlyArray<{
    readonly value: Value;
    readonly label: string;
    readonly sketch: ReactNode;
  }>;
}) {
  return (
    <RadioGroup
      aria-label={props.label}
      value={props.value}
      onValueChange={(next) => {
        const option = props.options.find((candidate) => candidate.value === next);
        if (option) props.onChange(option.value);
      }}
    >
      <div className="mt-3 mb-2 grid gap-3" style={OPTION_CARD_GRID}>
        {props.options.map((option) => (
          <Radio.Root
            key={option.value}
            value={option.value}
            data-setting-option
            className="group/option flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-xl border border-border/70 bg-card/60 p-2 outline-none transition-[background-color,border-color,box-shadow,translate] duration-200 ease-out hover:-translate-y-0.5 hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-7 focus-visible:outline-foreground/60 data-checked:border-transparent data-checked:bg-accent/30 data-checked:ring-2 data-checked:ring-ring data-checked:ring-inset motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <span
              aria-hidden
              className="block overflow-hidden rounded-lg border border-border/60 bg-background"
            >
              <svg viewBox="0 0 200 84" className="block h-auto max-h-32 w-full" fill="none">
                {option.sketch}
              </svg>
            </span>
            <span className="flex min-h-5 items-center justify-center text-center text-xs font-medium text-muted-foreground transition-colors group-hover/option:text-foreground group-data-checked/option:text-foreground">
              {option.label}
            </span>
          </Radio.Root>
        ))}
      </div>
    </RadioGroup>
  );
}
