// The shard-count bounds, in one place. 255 is a hard format limit: v0/v1 shards
// are `secrets.js-grempe` shares over GF(2^8), which has at most 255 evaluation
// points (see FORMAT.md §2). 3 is a UI policy floor. Both shard-count inputs bind
// `:min`/`:max` from these constants rather than hard-coding "3" and "255" in
// markup, so the browser's own validation cannot drift away from the checks below.
export const MIN_SHARDS = 3;
export const MAX_SHARDS = 255;

// Banana Split's fixed threshold policy: reconstruction requires a majority of
// the shards, i.e. floor(total / 2) + 1. This lives in one place so the
// generator (Share.vue) and the reprint view (Print.vue) can never disagree —
// they did once: Print.vue re-implemented the formula as floor(total/2)+2 and
// displayed the wrong "you need N more" count on reprints (finding F5).
//
// Note that this is the policy for a *new* split only. It is not a way to
// recover the threshold of an existing one: every shard records the threshold it
// was actually made with in its `r` field, and that record is the authority
// (finding F17). Recomputing it from a shard count a human typed is exactly the
// bug F17 describes.
export function defaultThreshold(totalShards: number): number {
  return Math.floor(totalShards / 2) + 1;
}

// Mirrors the min/max on the shard-count inputs. `v-model.number` on an
// `<input type="number">` hands us whatever the field holds, which includes ""
// for an empty box and fractions like 3.5 — neither is a shard count, so the
// range check alone is not enough.
export function isValidShardCount(value: unknown): value is number {
  return isWholeNumberWithin(value, MIN_SHARDS, MAX_SHARDS);
}

// Validates the threshold a shard carries in its `r` field, as handed back by
// `crypto.parse()`. Since F17 that number — not one derived from user input — is
// what gets printed onto the recovery sheets, so it has to be a usable count
// before it is allowed to reach the paper. `crypto.parse()` is deliberately a
// dumb JSON reader (the decode path is frozen — see FORMAT.md) and returns
// whatever `r` held, including a string, `null`, or nothing at all.
//
// The floor is 1, not MIN_SHARDS: the threshold is always below the share count,
// and a 2-of-2 split (`r === 2`) was reachable from older UIs whose `min="3"` was
// advisory. Nothing any released encoder produced can fail this check — every
// version of `share()` has written `Math.floor(total / 2) + 1`, an integer in
// range, or thrown before serializing anything.
export function isValidThreshold(value: unknown): value is number {
  return isWholeNumberWithin(value, 1, MAX_SHARDS);
}

function isWholeNumberWithin(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}
