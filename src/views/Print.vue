<template>
  <div>
    <div class="card measure" :transparent="needMoreShards">
      <h2 class="card-title">
        Print shards
        <div v-if="!numberEntered">
          <p>
            <label>Shards</label>
            <br />
            How many shards have you generated?
            <br>
            <input
              id="totalShards"
              v-model.number="totalShards"
              type="number"
              :min="minShards"
              :max="maxShards"
              step="1"
            />
          </p>
          <button id="generateBtn" class="button-card" @click="handleShardsInput">
            Import QR codes!
          </button>
        </div>
        <span v-if="title">
          for <em v-if="title"> {{ title }}</em>
        </span>
      </h2>
      <div v-if="numberEntered && needMoreShards">
        <qrcode-stream @decode="onDecode" />
      </div>
      <div v-else-if="numberEntered && threshold !== undefined">
        <button id="printBtn" class="button-card" @click="print">
          Print us!
        </button>
        <shard-info
          v-for="code in qrCodes"
          :key="code"
          :shard="code"
          :required-shards="threshold"
          :title="title"
        />
      </div>
    </div>
    <div v-if="numberEntered && needMoreShards">
      <div class="card flex" transparent="true">
        <qriously
          v-for="code in qrCodes"
          :key="code"
          class="card-qr"
          :value="code"
          :size="200"
        />
        <qriously
          v-for="n in remainingCodes"
          :key="n"
          class="remaining card-qr"
          :value="PLACEHOLDER_QR_DATA"
          :size="200"
        />
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import crypto, { Shard } from "../util/crypto";
import {
  MAX_SHARDS,
  MIN_SHARDS,
  isValidShardCount,
  isValidThreshold
} from "../util/shards";
import ShardInfo from "../components/ShardInfo.vue";

import Vue from "vue";

type PrintData = {
  shards: Shard[];
  qrCodes: Set<string>;
  totalShards?: number;
  numberEntered: boolean;
  PLACEHOLDER_QR_DATA: string;
};

export default Vue.extend({
  name: "Print",
  components: { ShardInfo },
  data(): PrintData {
    return {
      shards: [],
      qrCodes: new Set(),
      totalShards: undefined,
      numberEntered: false,
      PLACEHOLDER_QR_DATA: ""
    };
  },
  computed: {
    minShards(): number {
      return MIN_SHARDS;
    },
    maxShards(): number {
      return MAX_SHARDS;
    },
    // The first shard scanned is both the reference every later shard is checked
    // against and the source of everything on the reprinted sheet that is not
    // the shard itself. `undefined` until something has been scanned.
    firstShard(): Shard | undefined {
      return this.shards.length > 0 ? this.shards[0] : undefined;
    },
    title(): string {
      return this.firstShard === undefined ? "" : this.firstShard.title;
    },
    // Read from the shard payload, never derived from the announced total.
    // `crypto.share()` wrote the real threshold into every shard's `r` field and
    // `crypto.reconstruct()` treats that record as authoritative; deriving it
    // instead from the answer to "how many shards have you generated?" printed a
    // confidently wrong "you need N more" onto the new sheets whenever the user
    // misremembered the original total — the normal case, since they are
    // reprinting precisely because the paper trail is incomplete (finding F17).
    //
    // Still `undefined` until known, per the contract the template guards on.
    threshold(): number | undefined {
      return this.firstShard === undefined
        ? undefined
        : this.firstShard.requiredShards;
    },
    needMoreShards(): boolean {
      // Strictly "fewer than": scanning more codes than announced must not keep
      // the scanner open (and must not make `remainingCodes` go negative).
      return this.totalShards !== undefined && this.shards.length < this.totalShards;
    },
    remainingCodes(): number {
      if (!this.totalShards) {
        return 0;
      } else {
        return Math.max(0, this.totalShards - this.shards.length);
      }
    }
  },
  mounted: function() {
    this.$eventHub.$emit("foldGeneralInfo");
    this.$eventHub.$emit("clearAlerts");
  },
  methods: {
    onDecode: function(result: string): string | void {
      this.$eventHub.$emit("clearAlerts");
      if (result === "") {
        return;
      }
      if (this.qrCodes.has(result)) {
        this.$eventHub.$emit("showWarn", "Shard already seen");
        return;
      }
      let parsed;
      try {
        parsed = crypto.parse(result);
      } catch (error) {
        this.$eventHub.$emit("showError", error);
        return;
      }

      // This shard's `r` is what gets printed onto its sheet, so it has to be a
      // usable count before the shard is accepted at all. No shard any released
      // version produced can fail this; a corrupt or hand-made payload can.
      if (!isValidThreshold(parsed.requiredShards)) {
        this.$eventHub.$emit("showError", "no usable shard threshold!");
        return;
      }

      // The cross-shard agreement `crypto.reconstruct()` enforces, applied here
      // at scan time: shards that could never be combined must not end up on one
      // batch of reprinted sheets under a single "you need N more" annotation.
      //
      // Compared against the first scanned shard, gated on *having* one, rather
      // than against accumulated fields gated on their own truthiness — the
      // latter skipped the check entirely for a split with an empty title.
      const first = this.firstShard;
      if (first !== undefined) {
        if (first.title !== parsed.title) {
          this.$eventHub.$emit("showError", "title mismatch!");
          return;
        }
        if (first.nonce !== parsed.nonce) {
          this.$eventHub.$emit("showError", "nonce mismatch!");
          return;
        }
        if (first.requiredShards !== parsed.requiredShards) {
          this.$eventHub.$emit("showError", "threshold mismatch!");
          return;
        }
        if (first.version !== parsed.version) {
          this.$eventHub.$emit("showError", "version mismatch!");
          return;
        }
      }

      this.qrCodes.add(result);
      this.shards.push(parsed);
    },
    print: function() {
      window.print();
    },
    handleShardsInput: function() {
      if (isValidShardCount(this.totalShards)) {
        this.numberEntered = true;
      } else {
        this.$eventHub.$emit(
          "showError",
          `Please enter a whole number of shards between ${MIN_SHARDS} and ${MAX_SHARDS}.`
        );
      }
    },
    toggleMode: function() {
      this.numberEntered = !this.numberEntered;
    }
  }
});
</script>

<style>
.remaining {
  filter: blur(5px);
  opacity: 0.5;
}
/* Flip video to make it easier to use */
.qrcode-stream {
  transform: scaleX(-1);
  border-radius: 8px;
  overflow: hidden;
}
</style>
