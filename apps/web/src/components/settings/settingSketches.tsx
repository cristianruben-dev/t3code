import type {
  ChatWidth,
  ClientSettings,
  DiffLayout,
  EffortDisplay,
  HtmlPreviewWidth,
  ToolCallVisibility,
} from "@t3tools/contracts/settings";

const INK = "fill-foreground/15";
const STRONG = "fill-foreground/35";
/** The part a choice changes lights up when the card is picked or pointed at. */
const LIT =
  "fill-foreground/40 transition-[fill] duration-300 group-hover/option:fill-primary group-data-checked/option:fill-primary";
const LIT_SOFT =
  "fill-foreground/8 stroke-foreground/30 transition-[fill,stroke] duration-300 group-hover/option:fill-primary/15 group-hover/option:stroke-primary group-data-checked/option:fill-primary/15 group-data-checked/option:stroke-primary";
const LIT_LINE =
  "stroke-foreground/40 transition-[stroke] duration-300 group-hover/option:stroke-primary group-data-checked/option:stroke-primary";

function Bar(props: {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h?: number;
  readonly className?: string;
}) {
  const height = props.h ?? 5;
  return (
    <rect
      x={props.x}
      y={props.y}
      width={props.w}
      height={height}
      rx={Math.min(height / 2, 5)}
      className={props.className ?? INK}
    />
  );
}

const COLUMN = { comfortable: 88, chat: 88, wide: 136, full: 184 } as const;

export function ChatWidthSketch({ width }: { readonly width: ChatWidth }) {
  const w = COLUMN[width];
  const x = (200 - w) / 2;
  return (
    <>
      <Bar x={x + w * 0.55} y={9} w={w * 0.45} h={12} className={STRONG} />
      <Bar x={x} y={29} w={w * 0.95} />
      <Bar x={x} y={39} w={w * 0.8} />
      <Bar x={x} y={49} w={w * 0.55} />
      <rect x={x} y={62} width={w} height={15} rx={5} strokeWidth={1} className={LIT_SOFT} />
      <circle cx={x + w - 8} cy={69.5} r={4} className={LIT} />
    </>
  );
}

export function HtmlPreviewWidthSketch({ width }: { readonly width: HtmlPreviewWidth }) {
  const w = COLUMN[width];
  const x = (200 - w) / 2;
  return (
    <>
      <Bar x={56} y={9} w={84} />
      <Bar x={56} y={18} w={58} />
      <rect x={x} y={29} width={w} height={34} rx={5} strokeWidth={1} className={LIT_SOFT} />
      {[0.4, 0.7, 0.55, 0.9, 0.65].map((height, index) => (
        <rect
          key={height}
          x={x + w * (0.14 + index * 0.155)}
          y={57 - 22 * height}
          width={w * 0.1}
          height={22 * height}
          rx={1.5}
          className={LIT}
        />
      ))}
      <Bar x={56} y={70} w={70} />
    </>
  );
}

export function EffortDisplaySketch(props: {
  readonly display: EffortDisplay;
  readonly word: string;
}) {
  return (
    <>
      <rect
        x={24}
        y={26}
        width={152}
        height={32}
        rx={11}
        strokeWidth={1}
        className="fill-foreground/5 stroke-foreground/15"
      />
      <Bar x={36} y={39} w={46} h={6} className={STRONG} />
      {props.display === "label" ? (
        <text x={94} y={47} fontSize={14} fontWeight={500} className={LIT}>
          {props.word}
        </text>
      ) : (
        [6, 10, 14, 18].map((height, index) => (
          <rect
            key={height}
            x={95 + index * 8}
            y={51 - height}
            width={5}
            height={height}
            rx={1.5}
            className={index < 3 ? LIT : INK}
          />
        ))
      )}
      <circle cx={161} cy={42} r={8} className={STRONG} />
    </>
  );
}

export function TimeFormatSketch({ time }: { readonly time: string }) {
  return (
    <>
      <circle cx={44} cy={42} r={19} strokeWidth={1.5} className="stroke-foreground/25" />
      <path d="M44 42V31M44 42l8 5" strokeWidth={2.5} strokeLinecap="round" className={LIT_LINE} />
      <text x={78} y={51} fontSize={25} fontWeight={500} className={LIT}>
        {time}
      </text>
    </>
  );
}

function Key(props: { readonly x: number; readonly y: number; readonly text: string }) {
  const w = props.text.length > 1 ? 34 : 24;
  return (
    <>
      <rect
        x={props.x}
        y={props.y}
        width={w}
        height={24}
        rx={6}
        strokeWidth={1}
        className={LIT_SOFT}
      />
      <text
        x={props.x + w / 2}
        y={props.y + 16.5}
        fontSize={w > 24 ? 12 : 13}
        fontWeight={500}
        textAnchor="middle"
        className={LIT}
      >
        {props.text}
      </text>
    </>
  );
}

export function SendShortcutSketch(props: {
  readonly shortcut: ClientSettings["sendShortcut"];
  readonly modifier: string;
}) {
  const modWidth = props.modifier.length > 1 ? 34 : 24;
  const combo = (y: number) => (
    <>
      <Key x={184 - 24 - 6 - modWidth} y={y} text={props.modifier} />
      <Key x={160} y={y} text="↵" />
    </>
  );
  if (props.shortcut === "mod-enter-multiline") {
    return (
      <>
        <Bar x={16} y={21} w={62} className={STRONG} />
        <Key x={160} y={12} text="↵" />
        <Bar x={16} y={51} w={62} className={STRONG} />
        <Bar x={16} y={61} w={40} className={STRONG} />
        {combo(48)}
      </>
    );
  }
  return (
    <>
      <Bar x={16} y={33} w={70} className={STRONG} />
      {props.shortcut === "mod-enter" ? <Bar x={16} y={44} w={48} className={STRONG} /> : null}
      {props.shortcut === "mod-enter" ? combo(30) : <Key x={160} y={24} text="↵" />}
    </>
  );
}

export function FollowUpSketch({ behavior }: { readonly behavior: "queue" | "steer" }) {
  return behavior === "queue" ? (
    <>
      <path d="M16 42H112" strokeWidth={3} strokeLinecap="round" className="stroke-foreground/25" />
      <circle cx={112} cy={42} r={5} className={STRONG} />
      <path d="M121 42h8" strokeWidth={2} strokeDasharray="2 3" className={LIT_LINE} />
      <rect x={134} y={30} width={52} height={24} rx={8} strokeWidth={1} className={LIT_SOFT} />
      <Bar x={143} y={39.5} w={34} className={LIT} />
    </>
  ) : (
    <>
      <path d="M16 56H92" strokeWidth={3} strokeLinecap="round" className="stroke-foreground/25" />
      <path
        d="M92 56C112 56 112 34 132 34H178"
        strokeWidth={3}
        strokeLinecap="round"
        className={LIT_LINE}
      />
      <path d="M92 56H178" strokeWidth={2} strokeDasharray="2 5" className="stroke-foreground/15" />
      <rect x={66} y={10} width={52} height={24} rx={8} strokeWidth={1} className={LIT_SOFT} />
      <Bar x={75} y={19.5} w={34} className={LIT} />
      <path d="M92 37v11" strokeWidth={2} strokeLinecap="round" className={LIT_LINE} />
    </>
  );
}

export function SideThreadSketch({ target }: { readonly target: "panel" | "main" }) {
  return target === "panel" ? (
    <>
      <Bar x={58} y={14} w={44} h={11} className={STRONG} />
      <Bar x={16} y={34} w={84} />
      <Bar x={16} y={44} w={66} />
      <Bar x={16} y={62} w={92} h={13} />
      <rect x={122} y={8} width={70} height={68} rx={6} strokeWidth={1} className={LIT_SOFT} />
      <Bar x={132} y={18} w={34} className={LIT} />
      <Bar x={132} y={30} w={50} />
      <Bar x={132} y={40} w={42} />
    </>
  ) : (
    <>
      <rect x={8} y={8} width={184} height={68} rx={6} strokeWidth={1} className={LIT_SOFT} />
      <Bar x={50} y={18} w={56} className={LIT} />
      <Bar x={50} y={32} w={100} />
      <Bar x={50} y={42} w={78} />
      <Bar x={50} y={57} w={100} h={12} />
    </>
  );
}

function ToolRow(props: { readonly y: number; readonly w: number; readonly failed?: boolean }) {
  const tone = props.failed ? "fill-destructive/70" : INK;
  return (
    <>
      <rect x={24} y={props.y - 1} width={8} height={8} rx={2} className={tone} />
      <Bar x={38} y={props.y} w={props.w} h={6} className={tone} />
    </>
  );
}

export function ToolCallsSketch({ visibility }: { readonly visibility: ToolCallVisibility }) {
  const answer = (y: number) => (
    <>
      <Bar x={24} y={y} w={152} h={6} className={LIT} />
      <Bar x={24} y={y + 11} w={104} h={6} className={LIT} />
    </>
  );
  switch (visibility) {
    case "showAll":
      return (
        <>
          <ToolRow y={10} w={78} />
          <ToolRow y={24} w={96} failed />
          <ToolRow y={38} w={62} />
          {answer(57)}
        </>
      );
    case "hideSuccessful":
      return (
        <>
          <Bar x={24} y={14} w={90} h={6} className={STRONG} />
          <ToolRow y={32} w={96} failed />
          {answer(54)}
        </>
      );
    case "hideAll":
      return (
        <>
          <Bar x={24} y={18} w={90} h={6} className={STRONG} />
          {answer(44)}
        </>
      );
    case "zen":
      return answer(34);
  }
}

const DELETED = "fill-diff-deletion/60";
const ADDED = "fill-diff-addition/60";

export function DiffLayoutSketch({ layout }: { readonly layout: DiffLayout }) {
  return layout === "stacked" ? (
    <>
      <Bar x={24} y={11} w={110} />
      <Bar x={16} y={23} w={168} h={13} className="fill-diff-deletion/20" />
      <Bar x={24} y={27} w={92} className={DELETED} />
      <Bar x={16} y={40} w={168} h={13} className="fill-diff-addition/20" />
      <Bar x={24} y={44} w={120} className={ADDED} />
      <Bar x={24} y={60} w={84} />
      <Bar x={24} y={70} w={104} />
    </>
  ) : (
    <>
      <path d="M100 8V76" strokeWidth={1} className="stroke-foreground/20" />
      <Bar x={18} y={13} w={58} />
      <Bar x={112} y={13} w={58} />
      <Bar x={10} y={29} w={84} h={16} className="fill-diff-deletion/20" />
      <Bar x={18} y={34.5} w={52} className={DELETED} />
      <Bar x={106} y={29} w={84} h={16} className="fill-diff-addition/20" />
      <Bar x={112} y={34.5} w={66} className={ADDED} />
      <Bar x={18} y={55} w={44} />
      <Bar x={112} y={55} w={44} />
      <Bar x={18} y={66} w={62} />
      <Bar x={112} y={66} w={62} />
    </>
  );
}

function FileHeader(props: { readonly y: number; readonly w: number; readonly open: boolean }) {
  return (
    <>
      <Bar x={16} y={props.y} w={168} h={14} className="fill-foreground/8" />
      <path
        d={props.open ? `M23 ${props.y + 5.5}l3 3 3-3` : `M24.5 ${props.y + 4}l3 3-3 3`}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={LIT_LINE}
      />
      <Bar x={36} y={props.y + 4.5} w={props.w} className={LIT} />
    </>
  );
}

export function DiffFileStateSketch({ collapsed }: { readonly collapsed: boolean }) {
  return collapsed ? (
    <>
      <FileHeader y={8} w={64} open={false} />
      <FileHeader y={26} w={84} open={false} />
      <FileHeader y={44} w={50} open={false} />
      <FileHeader y={62} w={72} open={false} />
    </>
  ) : (
    <>
      <FileHeader y={8} w={64} open />
      <Bar x={36} y={28} w={96} />
      <Bar x={36} y={37} w={74} />
      <FileHeader y={48} w={84} open />
      <Bar x={36} y={67} w={88} />
      <Bar x={36} y={76} w={60} />
    </>
  );
}

export function DiffColorsSketch({ scheme }: { readonly scheme: "red-green" | "blue-orange" }) {
  const [deleted, added] =
    scheme === "red-green"
      ? ["var(--destructive)", "var(--success)"]
      : [
          "light-dark(var(--color-orange-600), var(--color-orange-400))",
          "light-dark(var(--color-blue-600), var(--color-blue-400))",
        ];
  return (
    <>
      <g style={{ fill: deleted }}>
        <rect x={16} y={17} width={168} height={22} rx={5} opacity={0.18} />
        <rect x={24} y={27} width={9} height={2} rx={1} />
        <rect x={42} y={25.5} width={92} height={5} rx={2.5} />
      </g>
      <g style={{ fill: added }}>
        <rect x={16} y={45} width={168} height={22} rx={5} opacity={0.18} />
        <rect x={24} y={55} width={9} height={2} rx={1} />
        <rect x={27.5} y={51.5} width={2} height={9} rx={1} />
        <rect x={42} y={53.5} width={118} height={5} rx={2.5} />
      </g>
    </>
  );
}
