import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { stopCaptions } from "../lib/captions.ts";
import { dwellFor } from "../lib/track.ts";

const read = async (name) => JSON.parse(await readFile(new URL(`../content/events-${name}.json`, import.meta.url), "utf8"));
const events = [...await read("prehistory"), ...await read("early"), ...await read("late")];
const words = (text) => text.trim().split(/\s+/).length;

test("every stop says what happened, then why it matters, with time to read both", () => {
  for (const event of events) {
    const captions = stopCaptions(event, dwellFor(event.significance));
    assert.deepEqual(captions.map((caption) => caption.text), [event.summary, event.whyItMatters], event.slug);
    for (const caption of captions) {
      const pace = words(caption.text) / (caption.ms / 60_000);
      assert.ok(pace <= 220, `${event.slug}: "${caption.label}" asks for ${Math.round(pace)} words a minute`);
    }
    const total = captions.reduce((sum, caption) => sum + caption.ms, 0);
    assert.ok(total >= dwellFor(event.significance), `${event.slug} leaves before its pause is over`);
    assert.ok(total <= 25_000, `${event.slug} holds the train for ${Math.round(total / 1000)} seconds`);
  }
});

test("a short caption at a landmark waits out the landmark's pause", () => {
  const captions = stopCaptions({ summary: "One.", whyItMatters: "Two." }, 9_000);
  assert.equal(captions[0].ms + captions[1].ms, 9_000);
  assert.ok(captions[1].ms > captions[0].ms);
});
