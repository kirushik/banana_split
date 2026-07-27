import Vue from "vue";
import crypto, { Shard } from "../../src/util/crypto";
import { defaultThreshold } from "../../src/util/shards";
import Combine from "../../src/views/Combine.vue";
import { mountView, shardPayload } from "./support/harness";

type CombineVm = Vue & {
  shards: Shard[];
  title: string;
  requiredShards?: number;
  needMoreShards: boolean;
  remainingCodes: number;
  passphrase: string;
  recoveredSecret?: string;
  onDecode: (payload: string) => void;
  reconstruct: () => void;
};

const mountCombine = () => mountView<CombineVm>(Combine);

describe("Combine — what it learns from the shards", () => {
  test("takes the threshold and the title from the payload", () => {
    const { wrapper } = mountCombine();
    const vm = wrapper.vm;

    expect(vm.requiredShards).toBeUndefined();
    expect(vm.title).toBe("");
    expect(vm.needMoreShards).toBe(true);
    expect(vm.remainingCodes).toBe(0);

    vm.onDecode(shardPayload({ t: "A split", r: 3 }));

    expect(vm.requiredShards).toBe(3);
    expect(vm.title).toBe("A split");
    expect(vm.remainingCodes).toBe(2);
  });

  test("keeps scanning until the payload's threshold is met", () => {
    const { wrapper } = mountCombine();
    const vm = wrapper.vm;

    vm.onDecode(shardPayload({ d: "8AQECAw==" }));
    expect(vm.needMoreShards).toBe(true);
    vm.onDecode(shardPayload({ d: "8AgMEBQ==" }));
    expect(vm.needMoreShards).toBe(true);
    vm.onDecode(shardPayload({ d: "8AwQFBg==" }));

    expect(vm.needMoreShards).toBe(false);
    expect(vm.remainingCodes).toBe(0);
  });

  test("recovers the secret from real shards", () => {
    const { wrapper, alerts } = mountCombine();
    const vm = wrapper.vm;

    const shards = crypto.share(
      "Secret message",
      "Five-way split",
      "correct-horse-battery-staple",
      5,
      defaultThreshold(5)
    );
    shards.slice(0, 3).forEach(shard => vm.onDecode(shard));
    expect(vm.needMoreShards).toBe(false);

    vm.passphrase = "correct horse battery staple";
    vm.reconstruct();

    expect(vm.recoveredSecret).toBe("Secret message");
    expect(alerts).toEqual([]);
  });
});

describe("Combine — cross-shard agreement at scan time", () => {
  const accept = (vm: CombineVm, overrides: Record<string, unknown> = {}) =>
    vm.onDecode(shardPayload(overrides));

  // The same four checks `crypto.reconstruct()` makes. Previously the version
  // mismatch was caught only after the whole batch and a passphrase had been
  // entered; the rest were caught here but only when the accumulated field
  // happened to be truthy.
  test.each([
    [{ t: "Another split" }, "title mismatch!"],
    [{ n: "ZGlmZmVyZW50LW5vbmNlLi4uLi4uLg==" }, "nonce mismatch!"],
    [{ r: 4 }, "threshold mismatch!"],
    [{ v: 2 }, "version mismatch!"]
  ])("rejects a shard that disagrees on %p", (overrides, message) => {
    const { wrapper, alerts } = mountCombine();
    const vm = wrapper.vm;

    accept(vm);
    accept(vm, { d: "8AgMEBQ==", ...overrides });

    expect(vm.shards).toHaveLength(1);
    expect(alerts).toEqual([{ level: "error", message }]);
  });

  test("still checks the title when the split has an empty one", () => {
    const { wrapper, alerts } = mountCombine();
    const vm = wrapper.vm;

    accept(vm, { t: "" });
    accept(vm, { t: "Some other split", d: "8AgMEBQ==" });

    expect(vm.shards).toHaveLength(1);
    expect(alerts).toEqual([{ level: "error", message: "title mismatch!" }]);
  });

  // Without this guard the scanner has no threshold to count towards and stays
  // open forever, reporting nothing at all.
  test.each([
    ["missing", undefined],
    ["null", null],
    ["a string", "3"],
    ["zero", 0],
    ["fractional", 2.5]
  ])("rejects a shard whose threshold is %s", (_why, r) => {
    const { wrapper, alerts } = mountCombine();
    const vm = wrapper.vm;

    vm.onDecode(JSON.stringify({ v: 1, t: "A split", r, d: "8AQID", n: "bg==" }));

    expect(vm.shards).toHaveLength(0);
    expect(vm.needMoreShards).toBe(true);
    expect(alerts).toEqual([
      { level: "error", message: "no usable shard threshold!" }
    ]);
  });

  test("warns on a re-scan instead of counting it twice", () => {
    const { wrapper, alerts } = mountCombine();
    const vm = wrapper.vm;

    accept(vm);
    accept(vm);

    expect(vm.shards).toHaveLength(1);
    expect(alerts).toEqual([{ level: "warn", message: "Shard already seen" }]);
  });
});
