/* eslint-disable security/detect-object-injection */
import { webcrypto } from "crypto";
import passPhrase from "../../src/util/passPhrase";

// generate() reads window.crypto.getRandomValues; jsdom does not always provide
// it, so back the test environment with Node's WebCrypto.
// @ts-ignore
if (typeof window !== "undefined" && !window.crypto) {
  // @ts-ignore
  window.crypto = webcrypto;
}

const wordlist = passPhrase.wordlist;

describe("passPhrase.wordlist", () => {
  test("is the full 7776-entry EFF/Diceware list with no duplicates", () => {
    expect(wordlist).toHaveLength(7776);
    expect(new Set(wordlist).size).toBe(7776);
  });
});

describe("passPhrase.generate", () => {
  afterEach(() => jest.restoreAllMocks());

  test("a single-word phrase is a member of the wordlist", () => {
    // Membership check that is robust to hyphenated entries (drop-down,
    // t-shirt, …): amount=1 means no '-' join, so no ambiguity.
    expect(wordlist).toContain(passPhrase.generate(1));
  });

  test("maps each random draw to wordlist[value % 7776], joined by '-'", () => {
    // Deterministic RNG: slot i yields value i, so indices 0..4 select the
    // first five words. (Comparing via join, not split, stays correct even if
    // any selected word contained a hyphen.)
    jest
      .spyOn(window.crypto, "getRandomValues")
      .mockImplementation((arr: any) => {
        for (let i = 0; i < arr.length; i++) arr[i] = i;
        return arr;
      });
    expect(passPhrase.generate(5)).toBe(
      [wordlist[0], wordlist[1], wordlist[2], wordlist[3], wordlist[4]].join("-")
    );
  });

  test("reaches words at index >= 2048 — the F1 keyspace truncation is gone", () => {
    // The pre-fix bug did `% 2048`, so wordlist[2048..7775] was unreachable.
    // Force value 3000 (< ceiling, and 3000 % 7776 = 3000): a high-index word.
    jest
      .spyOn(window.crypto, "getRandomValues")
      .mockImplementation((arr: any) => {
        for (let i = 0; i < arr.length; i++) arr[i] = 3000;
        return arr;
      });
    expect(passPhrase.generate(1)).toBe(wordlist[3000]);
  });

  test("rejects values >= 8*7776 to keep the modulo unbiased", () => {
    const ceiling = 8 * 7776; // 62208
    // Slot 0 is a value that must be rejected (and would otherwise map to
    // index ceiling % 7776 = 0 = "abacus"); slot 1 is accepted at index 5.
    jest
      .spyOn(window.crypto, "getRandomValues")
      .mockImplementation((arr: any) => {
        arr[0] = ceiling;
        for (let i = 1; i < arr.length; i++) arr[i] = 5;
        return arr;
      });
    // amount=2 with a 2-slot buffer guarantees one accepted slot per refill.
    // If the ceiling value were NOT rejected we'd see wordlist[0]; instead both
    // words come from the accepted index 5.
    expect(passPhrase.generate(2)).toBe([wordlist[5], wordlist[5]].join("-"));
  });

  test("falls back to msCrypto when window.crypto is unavailable (IE11)", () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, "crypto");
    try {
      Object.defineProperty(window, "crypto", {
        value: undefined,
        configurable: true
      });
      // @ts-ignore — legacy IE11 global
      window.msCrypto = webcrypto;
      expect(wordlist).toContain(passPhrase.generate(1));
    } finally {
      if (descriptor) {
        Object.defineProperty(window, "crypto", descriptor);
      }
      // @ts-ignore
      delete window.msCrypto;
    }
  });
});
