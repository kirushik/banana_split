<template>
  <div>
    <div class="card measure" :transparent="!recoveredSecret">
      <h2 class="card-title">
        Combine shards
        <span v-if="title">
          for <em v-if="title"> {{ title }}</em>
        </span>
      </h2>
      <div v-if="needMoreShards">
        <qrcode-stream @decode="onDecode" />
      </div>
      <div v-else>
        <p>
          <label>1. Secret Phrase</label>
          <input
            id="passphrase"
            v-model="passphrase"
            type="text"
            placeholder="type your passphrase"
            autofocus
            @keyup.enter="reconstruct"
          />
        </p>
        <p>
          <label>2. Secret</label>
          <textarea
            v-if="recoveredSecret"
            id="recoveredSecret"
            v-model="recoveredSecret"
            readonly
          />
          <textarea v-else readonly disabled />
        </p>
        <div v-if="!recoveredSecret">
          <button id="reconstructBtn" class="button-card" @click="reconstruct">
            Reconstruct Secret
          </button>
        </div>
      </div>
    </div>

    <div class="card flex" transparent="true" :framed="recoveredSecret && true">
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
</template>

<script lang="ts">
import crypto, { Shard } from "../util/crypto";
import { isValidThreshold } from "../util/shards";
import Vue from "vue";

type CombineData = {
  shards: Shard[];
  qrCodes: Set<string>;
  passphrase: string;
  recoveredSecret?: string;
  PLACEHOLDER_QR_DATA: string;
};

export default Vue.extend({
  name: "Combine",
  data(): CombineData {
    return {
      shards: [],
      qrCodes: new Set(),
      passphrase: "",
      recoveredSecret: undefined,
      PLACEHOLDER_QR_DATA: ""
    };
  },
  computed: {
    // Everything shared across shards is derived from the first one scanned
    // rather than accumulated into its own field, so there is a single answer to
    // "what split are we recovering?" and no way for the guards in `onDecode` to
    // drift from what the view actually displays.
    firstShard(): Shard | undefined {
      return this.shards.length > 0 ? this.shards[0] : undefined;
    },
    title(): string {
      return this.firstShard === undefined ? "" : this.firstShard.title;
    },
    // How many shards this split needs — as recorded in the payload, which is
    // what `crypto.reconstruct()` will hold us to.
    requiredShards(): number | undefined {
      return this.firstShard === undefined
        ? undefined
        : this.firstShard.requiredShards;
    },
    needMoreShards(): boolean {
      return (
        this.requiredShards === undefined ||
        this.shards.length < this.requiredShards
      );
    },
    remainingCodes(): number {
      if (this.requiredShards === undefined) {
        return 0;
      } else {
        return Math.max(0, this.requiredShards - this.shards.length);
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

      // The scanner stays open until `requiredShards` shards have been read, so
      // a payload whose `r` is not a usable count would otherwise leave the view
      // scanning forever with nothing to show for it.
      if (!isValidThreshold(parsed.requiredShards)) {
        this.$eventHub.$emit("showError", "no usable shard threshold!");
        return;
      }

      // Every cross-shard agreement `crypto.reconstruct()` enforces, checked
      // here at scan time so a mismatch surfaces on the offending shard instead
      // of after the whole batch plus a passphrase has been entered. Compared
      // against the first scanned shard, gated on *having* one: the previous
      // `if (this.title && …)` form silently skipped the title check for a split
      // whose title is empty, which Share.vue allows.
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
    reconstruct: function(): void {
      if (!this.passphrase) {
        return;
      }
      this.passphrase = this.passphrase
        .split(" ")
        .filter(el => el)
        .join("-");
      const shards = Array.from(this.shards);
      try {
        this.recoveredSecret = crypto.reconstruct(shards, this.passphrase);
      } catch (error) {
        this.$eventHub.$emit("showError", error);
      }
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
