import Vue from "vue";
import crypto, { Shard } from "../../src/util/crypto";
import { defaultThreshold } from "../../src/util/shards";
import Print from "../../src/views/Print.vue";
import ShardInfo from "../../src/components/ShardInfo.vue";
import { mountView, shardPayload } from "./support/harness";

// The wildcard `*.vue` shim types every SFC import as the bare `Vue`
// constructor, so the instance members a spec pokes at have to be named here.
type PrintVm = Vue & {
  totalShards?: number;
  numberEntered: boolean;
  shards: Shard[];
  title: string;
  threshold?: number;
  needMoreShards: boolean;
  remainingCodes: number;
  onDecode: (payload: string) => void;
  handleShardsInput: () => void;
};

const mountPrint = () => mountView<PrintVm>(Print);

// Announce a total and get past the "how many shards have you generated?" gate.
const announce = async (vm: PrintVm, totalShards: number) => {
  vm.totalShards = totalShards;
  vm.handleShardsInput();
  await vm.$nextTick();
};

describe("Print — where the printed threshold comes from (F17)", () => {
  // A real 3-of-5 split. Generated once: `crypto.share()` runs scrypt at
  // N = 2^15, which is slow by design.
  let fiveShards: string[];

  beforeAll(() => {
    fiveShards = crypto.share(
      "Secret message",
      "Five-way split",
      "correct-horse-battery-staple",
      5,
      defaultThreshold(5)
    );
  });

  // The exact reproduction from FOLLOWUP_F17_PRINT_THRESHOLD_PROVENANCE.md: the
  // user is reprinting *because* the paper trail is incomplete, so they
  // misremember the original total as 3. Every shard says `r: 3`; the answer
  // they typed says floor(3/2)+1 = 2. The sheets must carry 3.
  test("uses the threshold recorded in the shards, not one derived from the announced total", async () => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    await announce(vm, 3);
    fiveShards.slice(0, 3).forEach(shard => vm.onDecode(shard));
    await vm.$nextTick();

    expect(vm.shards).toHaveLength(3);
    expect(vm.threshold).toBe(3);
    // …and this is what the pre-F17 code would have printed instead.
    expect(defaultThreshold(3)).toBe(2);
    expect(alerts).toEqual([]);
  });

  test("the threshold it uses is the one crypto.reconstruct() will hold the user to", () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    fiveShards.forEach(shard => vm.onDecode(shard));

    expect(vm.threshold).toBe(defaultThreshold(5));
    // Two shards is one short of what the payload records, and reconstruct
    // agrees — so "you need 2 more QR codes" on the sheet is the truth.
    expect(() =>
      crypto.reconstruct(
        vm.shards.slice(0, vm.threshold! - 1),
        "correct-horse-battery-staple"
      )
    ).toThrow(/Not enough shards/);
    expect(
      crypto.reconstruct(
        vm.shards.slice(0, vm.threshold!),
        "correct-horse-battery-staple"
      )
    ).toBe("Secret message");
  });

  test("hands that threshold to the sheets it renders", async () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    await announce(vm, 3);
    fiveShards.slice(0, 3).forEach(shard => vm.onDecode(shard));
    await vm.$nextTick();

    const sheets = wrapper.findAllComponents(ShardInfo);
    expect(sheets).toHaveLength(3);
    for (let i = 0; i < sheets.length; i++) {
      expect(sheets.at(i).props("requiredShards")).toBe(3);
      expect(sheets.at(i).props("title")).toBe("Five-way split");
    }
  });

  test("has no threshold to offer before anything has been scanned", async () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    expect(vm.threshold).toBeUndefined();
    await announce(vm, 5);
    // Still undefined once a *count* is known — only a shard can supply it.
    expect(vm.threshold).toBeUndefined();
    expect(wrapper.findAllComponents(ShardInfo)).toHaveLength(0);
  });

  test("reads the title off the payload too", () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    expect(vm.title).toBe("");
    vm.onDecode(fiveShards[0]);
    expect(vm.title).toBe("Five-way split");
  });
});

describe("Print — cross-shard agreement at scan time", () => {
  const accept = (vm: PrintVm, overrides: Record<string, unknown> = {}) =>
    vm.onDecode(shardPayload(overrides));

  test("accepts shards that agree", () => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    accept(vm, { d: "8AQECAw==" });
    accept(vm, { d: "8AgMEBQ==" });

    expect(vm.shards).toHaveLength(2);
    expect(alerts).toEqual([]);
  });

  // Each of these is a check `crypto.reconstruct()` already enforces. Rejecting
  // them at scan time keeps shards that can never be combined off one batch of
  // sheets carrying a single "you need N more" annotation.
  test.each([
    [{ t: "Another split" }, "title mismatch!"],
    [{ n: "ZGlmZmVyZW50LW5vbmNlLi4uLi4uLg==" }, "nonce mismatch!"],
    [{ r: 4 }, "threshold mismatch!"],
    [{ v: 2 }, "version mismatch!"]
  ])("rejects a shard that disagrees on %p", (overrides, message) => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    accept(vm);
    accept(vm, { d: "8AgMEBQ==", ...overrides });

    expect(vm.shards).toHaveLength(1);
    expect(alerts).toEqual([{ level: "error", message }]);
  });

  // The old guards read `if (this.title && this.title !== parsed.title)`, so a
  // split with an empty title — which Share.vue permits — disabled the check.
  test("still checks the title when the split has an empty one", () => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    accept(vm, { t: "" });
    accept(vm, { t: "", d: "8AgMEBQ==" });
    expect(vm.shards).toHaveLength(2);

    accept(vm, { t: "Some other split", d: "8AwQFBg==" });
    expect(vm.shards).toHaveLength(2);
    expect(alerts).toEqual([{ level: "error", message: "title mismatch!" }]);
  });

  // Since F17 the printed number comes from the payload rather than from a
  // validated input, so the payload has to be checked before it reaches paper.
  // Nothing any released encoder produced can fail this — every version of
  // `share()` wrote `Math.floor(total / 2) + 1` — but a corrupt or hand-made QR
  // code can, and "You need NaN more QR codes like this" must never be printed.
  test.each([
    ["missing", undefined],
    ["null", null],
    ["a string", "3"],
    ["zero", 0],
    ["negative", -1],
    ["fractional", 2.5],
    ["past the GF(2^8) share limit", 256]
  ])("rejects a shard whose threshold is %s", (_why, r) => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    vm.onDecode(JSON.stringify({ v: 1, t: "A split", r, d: "8AQID", n: "bg==" }));

    expect(vm.shards).toHaveLength(0);
    expect(alerts).toEqual([
      { level: "error", message: "no usable shard threshold!" }
    ]);
  });

  test("reports a payload it cannot parse", () => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    vm.onDecode("this is not a shard");

    expect(vm.shards).toHaveLength(0);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].level).toBe("error");
  });

  test("ignores an empty decode, and warns rather than silently dropping a re-scan", () => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    vm.onDecode("");
    expect(vm.shards).toHaveLength(0);
    expect(alerts).toEqual([]);

    accept(vm);
    accept(vm);
    expect(vm.shards).toHaveLength(1);
    expect(alerts).toEqual([{ level: "warn", message: "Shard already seen" }]);
  });
});

describe("Print — the announced total, which now only governs scanning", () => {
  test.each([[undefined], [2], [256], [3.5]])(
    "refuses to start scanning for %p shards",
    rejected => {
      const { wrapper, alerts } = mountPrint();
      const vm = wrapper.vm;

      vm.totalShards = rejected;
      vm.handleShardsInput();

      expect(vm.numberEntered).toBe(false);
      // The bounds in the message come from the same constants the input's
      // `:min`/`:max` are bound to, so they cannot drift apart.
      expect(alerts).toEqual([
        {
          level: "error",
          message: "Please enter a whole number of shards between 3 and 255."
        }
      ]);
    }
  );

  test("starts scanning for a whole number in range", async () => {
    const { wrapper, alerts } = mountPrint();
    const vm = wrapper.vm;

    await announce(vm, 3);

    expect(vm.numberEntered).toBe(true);
    expect(alerts).toEqual([]);
  });

  test("keeps the scanner open until the announced number has been scanned", async () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    await announce(vm, 3);
    expect(vm.needMoreShards).toBe(true);
    expect(vm.remainingCodes).toBe(3);

    vm.onDecode(shardPayload({ d: "8AQECAw==" }));
    vm.onDecode(shardPayload({ d: "8AgMEBQ==" }));
    expect(vm.needMoreShards).toBe(true);
    expect(vm.remainingCodes).toBe(1);

    vm.onDecode(shardPayload({ d: "8AwQFBg==" }));
    expect(vm.needMoreShards).toBe(false);
    expect(vm.remainingCodes).toBe(0);
  });

  // Guards the clamp: an overshoot must not reopen the scanner or render a
  // negative number of placeholder QR codes.
  test("clamps if more shards are held than were announced", async () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    await announce(vm, 3);
    ["8AQECAw==", "8AgMEBQ==", "8AwQFBg==", "8BAUGBw=="].forEach(d =>
      vm.onDecode(shardPayload({ d }))
    );

    expect(vm.shards).toHaveLength(4);
    expect(vm.needMoreShards).toBe(false);
    expect(vm.remainingCodes).toBe(0);
  });

  test("nothing to scan and nothing to print before a count is entered", () => {
    const { wrapper } = mountPrint();
    const vm = wrapper.vm;

    expect(vm.numberEntered).toBe(false);
    expect(vm.needMoreShards).toBe(false);
    expect(vm.remainingCodes).toBe(0);
  });
});
