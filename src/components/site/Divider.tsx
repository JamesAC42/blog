import { DIVIDERS, type DividerKind } from "./ornaments";

/** One of the seven static section dividers, exactly as drawn in the mockup. */
export function Divider({ kind }: { kind: DividerKind }) {
  const d = DIVIDERS[kind];
  return (
    <div
      className={`dv ${kind}`}
      style={{ "--f": d.f } as React.CSSProperties}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: d.svg }}
    />
  );
}
