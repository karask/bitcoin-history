import type { CSSProperties, ReactNode } from "react";
import type { Caption } from "@/lib/captions";

/**
 * The stop's captions. Wide screens stack them and light the one being read; small ones show one at a
 * time above two tabs, which also fill up to show how long each stays. Every caption keeps its
 * space from the start, so the panel never jumps while someone is reading.
 */
export default function RideCaptions({ captions, active, running, speed, onSelect, children }: {
  captions: Caption[]; active: number;
  /** The clock is running: the ride is playing and the train has stopped here. */
  running: boolean;
  speed: number; onSelect: (index: number) => void;
  /** The way into the full record, beside the tabs on small screens. */
  children: ReactNode;
}) {
  return <div className={`ride-captions${running ? " is-running" : ""}`}>
    <div className="caption-stack">
      {captions.map((caption, index) => <p key={caption.label} className={`ride-caption${index === active ? " is-active" : ""}`}>
        <b className="context-label">{caption.label}</b>{caption.text}
      </p>)}
    </div>
    <div className="caption-foot">
      <div className="caption-tabs" role="group" aria-label="Captions">
        {captions.map((caption, index) => <button key={caption.label} type="button" aria-pressed={index === active} onClick={() => onSelect(index)}
          className={index < active ? "is-read" : undefined} style={{ "--caption-ms": `${Math.round(caption.ms / speed)}ms` } as CSSProperties}>
          {caption.label}<i aria-hidden="true" />
        </button>)}
      </div>
      {children}
    </div>
  </div>;
}
