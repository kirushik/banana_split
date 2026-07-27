import {
  MAX_SHARDS,
  MIN_SHARDS,
  defaultThreshold,
  isValidShardCount,
  isValidThreshold
} from "../../src/util/shards";

describe("defaultThreshold", () => {
  // The bug fixed in F5 was Print.vue computing floor(total/2)+2 instead of
  // floor(total/2)+1 — e.g. total=5 showed "need 4" instead of the correct 3.
  test.each([
    [3, 2],
    [4, 3],
    [5, 3], // the exact case from finding F5
    [6, 4],
    [7, 4],
    [10, 6],
    [19, 10],
    [255, 128]
  ])("threshold for %i total shards is %i", (total, expected) => {
    expect(defaultThreshold(total)).toBe(expected);
  });

  // A lower bound alone is too weak to pin the policy: floor(8/2)+2 = 6 is also
  // "more than half of 8". Assert the threshold is the *smallest* strict
  // majority, which is the property that makes floor(n/2)+1 the only answer.
  test("is the smallest strict majority across the whole UI range", () => {
    for (let n = 3; n <= 255; n++) {
      const threshold = defaultThreshold(n);
      expect(threshold).toBeGreaterThan(n / 2);
      expect(threshold - 1).toBeLessThanOrEqual(n / 2);
    }
  });
});

describe("isValidShardCount", () => {
  test("accepts every whole number the UI offers", () => {
    for (let n = MIN_SHARDS; n <= MAX_SHARDS; n++) {
      expect(isValidShardCount(n)).toBe(true);
    }
  });

  test("is bounded by the constants the inputs bind their min/max from", () => {
    expect(MIN_SHARDS).toBe(3);
    // A hard format limit, not a policy one: v0/v1 shards are Shamir shares
    // over GF(2^8), which has 255 evaluation points.
    expect(MAX_SHARDS).toBe(255);
    expect(isValidShardCount(MIN_SHARDS - 1)).toBe(false);
    expect(isValidShardCount(MAX_SHARDS + 1)).toBe(false);
  });

  // Annotated as unknown[][] on purpose: these are the values the input can
  // actually hand us, not just out-of-range numbers.
  const rejected: unknown[][] = [
    [2, "below the minimum"],
    [256, "above the maximum"],
    [0, "zero"],
    [-5, "negative"],
    [3.5, "fractional — type=number accepts it, step=1 only nudges the spinner"],
    [Number.NaN, "NaN"],
    [Number.POSITIVE_INFINITY, "infinite"],
    ["", "an emptied input, which v-model.number leaves as a string"],
    ["5", "a numeric string"],
    [undefined, "the initial data value"],
    [null, "null"]
  ];

  test.each(rejected)("rejects %p (%s)", value => {
    expect(isValidShardCount(value)).toBe(false);
  });
});

// Guards the value Print.vue prints onto the recovery sheets since F17. That
// number now comes out of a scanned QR code rather than out of a validated
// input, so it has to be checked on the way in.
describe("isValidThreshold", () => {
  test("accepts every threshold a released encoder could have written", () => {
    // `share()` has always recorded `Math.floor(total / 2) + 1`.
    for (let total = 2; total <= MAX_SHARDS; total++) {
      expect(isValidThreshold(defaultThreshold(total))).toBe(true);
    }
  });

  // Deliberately looser than isValidShardCount at the bottom: the threshold is
  // always below the share count, and older UIs enforced their `min="3"` only
  // as an advisory attribute, so a 2-of-2 split was reachable.
  test("accepts a threshold below the shard-count minimum", () => {
    expect(isValidThreshold(1)).toBe(true);
    expect(isValidThreshold(2)).toBe(true);
  });

  const rejected: unknown[][] = [
    [0, "zero — no split needs no shards"],
    [-1, "negative"],
    [2.5, "fractional"],
    [MAX_SHARDS + 1, "past the GF(2^8) share limit"],
    [Number.NaN, "NaN"],
    [Number.POSITIVE_INFINITY, "infinite"],
    ["3", "a numeric string, which JSON.parse hands back verbatim"],
    [undefined, "absent — an `r`-less payload"],
    [null, "null"],
    [{}, "an object"]
  ];

  test.each(rejected)("rejects %p (%s)", value => {
    expect(isValidThreshold(value)).toBe(false);
  });
});
