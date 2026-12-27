/**
 * What a stop says while the train waits: first what happened, then why it matters.
 *
 * Free of imports, so tests can load it directly and check every record's pacing.
 */
export type Caption = { label: string; text: string; ms: number };

/** Time to look up and find the caption, then an unhurried reading pace (about 210 words a minute). */
const SETTLE_MS = 1_400;
const WORD_MS = 280;

const readingTime = (text: string) => SETTLE_MS + text.trim().split(/\s+/).length * WORD_MS;

/**
 * The captions for one stop. The train leaves when the last one has had its time, and never
 * before `minimumMs`, so a landmark with few words still gets its longer pause.
 */
export function stopCaptions(event: { summary: string; whyItMatters: string }, minimumMs = 0): Caption[] {
  const captions = [
    { label: "What happened", text: event.summary, ms: readingTime(event.summary) },
    { label: "Why it matters", text: event.whyItMatters, ms: readingTime(event.whyItMatters) },
  ];
  const total = captions.reduce((sum, caption) => sum + caption.ms, 0);
  captions[captions.length - 1].ms += Math.max(0, minimumMs - total);
  return captions;
}
