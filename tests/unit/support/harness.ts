// Shared setup for the component tests.
//
// The views under test are normally mounted inside the app `main.ts` builds, and
// they lean on three things it installs on the Vue constructor: the `$eventHub`
// alert bus, and the `qrcode-stream` / `qriously` global components. A component
// test mounts a single view on a bare Vue, so this module supplies all three.
require("fast-text-encoding"); // NodeJS requires this polyfill

import Vue, { VueConstructor } from "vue";
import { Wrapper, shallowMount } from "@vue/test-utils";

// Stand-ins for the two components `main.ts` registers globally via plugins.
// `shallowMount` replaces them with stubs anyway; they exist so that Vue can
// resolve the tags at all instead of warning about unknown custom elements.
Vue.component("qrcode-stream", { render: h => h("div") });
Vue.component("qriously", { render: h => h("div") });

Vue.config.productionTip = false;

export type Alert = { level: "error" | "warn"; message: string };

export type MountedView<V extends Vue> = {
  wrapper: Wrapper<V>;
  // Every alert the view has raised since it last emitted `clearAlerts`.
  // `clearAlerts` empties this exactly as `Alert.vue` clears the banner, so a
  // spec can assert on what one `onDecode` call reported without having to
  // filter out the noise from earlier calls.
  alerts: Alert[];
};

export function mountView<V extends Vue>(
  component: VueConstructor
): MountedView<V> {
  const alerts: Alert[] = [];
  const eventHub = new Vue();

  eventHub.$on("clearAlerts", () => {
    alerts.length = 0;
  });
  eventHub.$on("showError", (message: unknown) => {
    alerts.push({ level: "error", message: String(message) });
  });
  eventHub.$on("showWarn", (message: unknown) => {
    alerts.push({ level: "warn", message: String(message) });
  });

  const wrapper = shallowMount(component, { mocks: { $eventHub: eventHub } });
  return { wrapper: wrapper as Wrapper<V>, alerts };
}

// A syntactically valid v1 shard envelope. The views only ever read a payload
// through `crypto.parse()`, which is a plain JSON reader — it never inspects `d`
// or `n` — so a hand-built envelope is enough to exercise everything except an
// actual reconstruction, and costs nothing (a real `crypto.share()` runs scrypt
// at N = 2^15).
export function shardPayload(
  overrides: Record<string, unknown> = {}
): string {
  return JSON.stringify({
    v: 1,
    t: "A split",
    r: 3,
    d: "8AQIDBAU=",
    n: "bm9uY2UtZ29lcy1oZXJlLi4uLi4=",
    ...overrides
  });
}
