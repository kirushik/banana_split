import Vue from "vue";
import { MAX_SHARDS, MIN_SHARDS, defaultThreshold } from "../../src/util/shards";
import Share from "../../src/views/Share.vue";
import { mountView } from "./support/harness";

type ShareVm = Vue & {
  title: string;
  secret: string;
  totalShards: number;
  encryptionMode: boolean;
  shardCountValid: boolean;
  requiredShards?: number;
  requiredShardsLabel: string;
  minShards: number;
  maxShards: number;
  shards: string[];
};

const mountShare = () => mountView<ShareVm>(Share);

// Share is the one place where the threshold policy is *decided*, so unlike
// Print it is right for it to derive the threshold from the count on screen.
// What it must not do is let an unusable count reach `crypto.share()` or the
// `required: true` Number prop on ShardInfo.
describe("Share — the threshold it decides", () => {
  test("is the majority rule for a usable count", () => {
    const { wrapper } = mountShare();
    const vm = wrapper.vm;

    for (const total of [3, 5, 19, MAX_SHARDS]) {
      vm.totalShards = total;
      expect(vm.shardCountValid).toBe(true);
      expect(vm.requiredShards).toBe(defaultThreshold(total));
      expect(vm.requiredShardsLabel).toBe(String(defaultThreshold(total)));
    }
  });

  test.each([[undefined], [2], [256], [3.5], [""], [null]])(
    "is withheld for a count of %p",
    rejected => {
      const { wrapper } = mountShare();
      const vm = wrapper.vm;

      vm.totalShards = rejected as number;

      expect(vm.shardCountValid).toBe(false);
      expect(vm.requiredShards).toBeUndefined();
      // An em dash rather than the "1" that `Math.floor("" / 2) + 1` produced.
      expect(vm.requiredShardsLabel).toBe("—");
      // And nothing is generated, so no bogus threshold can reach a sheet.
      expect(vm.shards).toEqual([]);
    }
  );

  test("generates nothing until the count is usable, even in encryption mode", () => {
    const { wrapper } = mountShare();
    const vm = wrapper.vm;

    vm.encryptionMode = true;
    vm.totalShards = (3.5 as unknown) as number;

    expect(vm.shards).toEqual([]);
  });
});

describe("Share — the shard-count input", () => {
  test("binds its bounds from the shared constants", () => {
    const { wrapper } = mountShare();

    const input = wrapper.find("#totalShards");
    expect(input.attributes("min")).toBe(String(MIN_SHARDS));
    expect(input.attributes("max")).toBe(String(MAX_SHARDS));
    // Same numbers `isValidShardCount()` enforces — one source of truth, so the
    // browser's own validation cannot drift away from the app's.
    expect(wrapper.vm.minShards).toBe(MIN_SHARDS);
    expect(wrapper.vm.maxShards).toBe(MAX_SHARDS);
  });

  test("disables generation while the count is unusable", async () => {
    const { wrapper } = mountShare();
    const vm = wrapper.vm;

    vm.totalShards = (3.5 as unknown) as number;
    await vm.$nextTick();
    expect(wrapper.find("#generateBtn").attributes("disabled")).toBe("disabled");

    vm.totalShards = 5;
    await vm.$nextTick();
    expect(wrapper.find("#generateBtn").attributes("disabled")).toBeUndefined();
  });
});
