<template>
  <div>
    <div class="card" :transparent="!encryptionMode">
      <h2 class="card-title">
        Create a secret split
      </h2>
      <p>
        <label>1. Name of your split</label>
        <input
          id="secretTitle"
          v-model="title"
          type="text"
          :disabled="encryptionMode"
          placeholder="Ex: 'My Bitcoin seed phrase'"
          autofocus
        />
      </p>
      <p>
        <label>2. Secret</label>
        <textarea
          id="secret"
          v-model="secret"
          :class="{ tooLong: secretTooLong }"
          :disabled="encryptionMode"
          placeholder="Your secret goes here"
        />
        <span v-if="secretTooLong" class="error-text">
          Inputs longer than 1024 characters make QR codes illegible
        </span>
      </p>
      <p>
        <label>3. Shards</label>
        <br />
        Will require any {{ requiredShardsLabel }} shards out of
        <input
          id="totalShards"
          v-model.number="totalShards"
          :disabled="encryptionMode"
          type="number"
          :min="minShards"
          :max="maxShards"
          step="1"
        />
        to reconstruct
        <br />
        <span v-if="!shardCountValid" class="error-text">
          Enter a whole number of shards between {{ minShards }} and
          {{ maxShards }}
        </span>
      </p>
      <button
        id="generateBtn"
        class="button-card"
        :disabled="secretTooLong || !shardCountValid"
        :hidden="encryptionMode"
        v-on:click="toggleMode"
      >
        Generate QR codes!
      </button>
      <button
        id="backToEditBtn"
        class="button-card"
        :disabled="secretTooLong"
        :hidden="!encryptionMode"
        v-on:click="toggleMode"
      >
        Back to editing data
      </button>
    </div>

    <div v-if="encryptionMode && requiredShards !== undefined">
      <div class="card" framed="true" transparent="true">
        <label>4. Your passphrase for the recovery is:</label>
        <div class="flex justify-between align-center">
          <canvas-text :text="recoveryPassphrase" />
          <button class="button-icon" @click="regenPassphrase">
            &#x21ba;
          </button>
        </div>
      </div>
      <div class="card" transparent="true">
        <button id="printBtn" class="button-card" @click="print">
          Print us!
        </button>
        <shard-info
          v-for="shard in shards"
          :key="shard"
          :shard="shard"
          :required-shards="requiredShards"
          :title="title"
        />
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import passPhrase from "../util/passPhrase";
import crypto from "../util/crypto";
import {
  MAX_SHARDS,
  MIN_SHARDS,
  defaultThreshold,
  isValidShardCount
} from "../util/shards";

import ShardInfo from "../components/ShardInfo.vue";
import CanvasText from "../components/CanvasText.vue";
import Vue from "vue";

type ShareData = {
  title: string;
  secret: string;
  totalShards: number;
  recoveryPassphrase: string;
  encryptionMode: boolean;
};

export default Vue.extend({
  name: "Share",
  components: { ShardInfo, CanvasText },
  data(): ShareData {
    return {
      title: "",
      secret: "",
      totalShards: 3, // TODO: 5
      recoveryPassphrase: "",
      encryptionMode: false
    };
  },
  computed: {
    minShards(): number {
      return MIN_SHARDS;
    },
    maxShards(): number {
      return MAX_SHARDS;
    },
    secretTooLong(): boolean {
      return this.secret.length > 1024;
    },
    // Gates generation the same way `secretTooLong` does: a fractional or empty
    // count would otherwise reach crypto.share() and fail deep inside secrets.js.
    shardCountValid(): boolean {
      return isValidShardCount(this.totalShards);
    },
    // Same contract as Print.vue's `threshold`: `undefined` while the count is
    // not usable, so a coerced value ("" divides to 0, giving a bogus 1) can
    // neither be printed nor reach ShardInfo's required Number prop.
    requiredShards(): number | undefined {
      return isValidShardCount(this.totalShards) ? defaultThreshold(this.totalShards) : undefined;
    },
    requiredShardsLabel(): string {
      return this.requiredShards === undefined ? "—" : String(this.requiredShards);
    },
    shards(): string[] {
      this.$eventHub.$emit("clearAlerts");
      if (!this.encryptionMode || this.requiredShards === undefined) {
        return [];
      }
      try {
        return crypto.share(
          this.secret,
          this.title,
          this.recoveryPassphrase,
          this.totalShards,
          this.requiredShards
        );
      } catch (error) {
        this.$eventHub.$emit("showError", error);
        this.toggleMode(); // back to editing
      }
      return [];
    }
  },
  created: function() {
    this.regenPassphrase();
  },
  mounted: function() {
    this.$eventHub.$emit("foldGeneralInfo");
    this.$eventHub.$emit("clearAlerts");
  },
  methods: {
    regenPassphrase: function() {
      if (process.env.NODE_ENV === "test") {
        this.recoveryPassphrase = "TEST";
        return;
      }
      this.recoveryPassphrase = passPhrase.generate(4);
    },
    print: function() {
      window.print();
    },
    toggleMode: function() {
      this.encryptionMode = !this.encryptionMode;
    }
  }
});
</script>

<style>
textarea.tooLong {
  border: 5px solid red;
}
input[type="number"] {
  width: 64px;
  text-align: center;
}
.error-text {
  color: red;
}
</style>
