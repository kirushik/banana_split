/* eslint-disable security/detect-object-injection */
require("fast-text-encoding"); // NodeJS requires this polyfill

import crypto, { Shard } from "../../src/util/crypto";

// Frozen golden decode vectors. These are the executable specification of the
// v0/v1 wire format (see FORMAT.md). Any change to a decrypted output here is a
// format regression and a RELEASE BLOCKER — never "fix" a failing vector by
// editing it; a failure means decode behavior changed. Regenerate only with the
// committed generator and a deliberate, reviewed format decision.
const goldenVectors: {
  v0: GoldenVector[];
  v1: GoldenVector[];
} = require("./fixtures/golden-vectors.json");

type GoldenVector = {
  name: string;
  passphrase: string;
  required: number;
  total: number;
  expected: string;
  shards: string[];
};

test("encodes-decodes empty values", () => {
  var shards = crypto.share("", "", "", 3, 2);
  var parsed = shards.map(s => crypto.parse(s));
  var reconstructed = crypto.reconstruct(parsed, "");
  expect(reconstructed).toBe("");
});

test("properly deserializes metadata", () => {
  var shards = crypto.share(
    "Secret message",
    "Secret title",
    "correct-horse-battery-staple",
    5,
    3
  );
  var parsed = shards.map(s => crypto.parse(s));
  parsed.forEach(message => {
    expect(message.title).toBe("Secret title");
    expect(message.requiredShards).toBe(3);
    expect(message.nonce).toBe(parsed[0].nonce);
  });
});

test("works with any 2 shards out of 3", () => {
  var shards = crypto.share(
    "Secret message",
    "Secret title",
    "correct-horse-battery-staple",
    3,
    2
  );
  var parsed = shards.map(s => crypto.parse(s));
  [[0, 1], [0, 2], [1, 2], [1, 0], [2, 0], [2, 1]].forEach(([i, j]) => {
    expect(
      crypto.reconstruct([parsed[i], parsed[j]], "correct-horse-battery-staple")
    ).toBe("Secret message");
  });
});

test("fails with incorrect password", () => {
  var shards = crypto.share(
    "Secret message",
    "Secret title",
    "correct-horse-battery-staple",
    5,
    3
  );
  var parsed = shards.map(s => crypto.parse(s));
  expect(() => crypto.reconstruct(parsed, "")).toThrow(
    "Unable to decrypt the secret"
  );
});

test("works with unicode strings", () => {
  var shards = crypto.share(
    "Текст сообщения",
    "Это секрет",
    "correct-horse-battery-staple",
    5,
    3
  );
  var parsed = shards.map(s => crypto.parse(s));
  parsed.forEach(message => {
    expect(message.title).toBe("Это секрет");
  });

  var reconstructed = crypto.reconstruct(
    parsed,
    "correct-horse-battery-staple"
  );
  expect(reconstructed).toBe("Текст сообщения");
});

test("reconstructs the reference example of v0 serialization", () => {
  var shards = [
    '{"t":"Very secret info","r":2,"d":"803c12929ba469d720a63fc8ca6f6ef1cc441f8f0b830ea04f8a484169ec800e4a7","n":"29abbb2c509adedb470f6d3fd3d083362b8c1a9283adf987"}',
    '{"t":"Very secret info","r":2,"d":"801b4196813bb664141169f939414fec30c7f343326d8df45e557b25b0249fd43e2","n":"29abbb2c509adedb470f6d3fd3d083362b8c1a9283adf987"}',
    '{"t":"Very secret info","r":2,"d":"80275318760b66ee5a1d7430dbf8769fda05e9e1ff7447eaa78539fbed006f0390b","n":"29abbb2c509adedb470f6d3fd3d083362b8c1a9283adf987"}'
  ].map(s => crypto.parse(s));

  [[0, 1], [0, 2], [1, 2], [1, 0], [2, 0], [2, 1]].forEach(([i, j]) => {
    expect(
      crypto.reconstruct([shards[i], shards[j]], "amazing-daring-panda-horror")
    ).toBe("Any questions?");
  });
});

test("reconstructs the reference example of v1 serialization", () => {
  var shards = [
    '{"v":1,"t":"Pssst","r":2,"d":"8AdI3F1Xn4CK9mXEVWLWgg2gzho5WV38E/hn1OYyRMZenL/Jm6dmrZoiji2ZlMSVEW+XN9WW1I/ilDC1yiu4oBa4=","n":"a17TDZHP2iL/sdPHgFJUP3NlAC7bDgrp"}',
    '{"v":1,"t":"Pssst","r":2,"d":"8ArluLqrT3URnL+IqsHddG9MpXqvSNt5JBLfTqSJmCg4raIFLg2XhfbnFLCTgCumI4qByThq9bBxnwLy8EgEHYiw=","n":"a17TDZHP2iL/sdPHgFJUP3NlAC7bDgrp"}',
    '{"v":1,"t":"Pssst","r":2,"d":"8A2tZOf80PWbatpM/6ML9mLrUFkOu4kpyUiY62bPA6HmkVVtQpfosdF3nuhpo6K3MfmjsJ8ROokDShDgNka/ptFI=","n":"a17TDZHP2iL/sdPHgFJUP3NlAC7bDgrp"}'
  ].map(s => crypto.parse(s));

  [[0, 1], [0, 2], [1, 2], [1, 0], [2, 0], [2, 1]].forEach(([i, j]) => {
    expect(
      crypto.reconstruct([shards[i], shards[j]], "excess-torch-unfold-fix")
    ).toBe("Version one is all-around better");
  });
});

test("throws an error if nonces mismatch", () => {
  var shards = crypto
    .share("Message", "Title", "correct-horse-battery-staple", 3, 2)
    .map(s => crypto.parse(s));
  shards[0].nonce = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  expect(() =>
    crypto.reconstruct([shards[0], shards[1]], "correct-horse-battery-staple")
  ).toThrow(/Nonces mismatch/);
});

test("throws an error if titles mismatch", () => {
  var shards = crypto
    .share("Message", "Title", "correct-horse-battery-staple", 3, 2)
    .map(s => crypto.parse(s));
  shards[0].title = "Completely different title";
  expect(() =>
    crypto.reconstruct([shards[0], shards[1]], "correct-horse-battery-staple")
  ).toThrow(/Titles mismatch/);
});

test("doesn't work if less shards than necessary are supplied", () => {
  var shards = crypto
    .share("Message", "Title", "correct-horse-battery-staple", 5, 3)
    .map(s => crypto.parse(s));
  expect(() =>
    crypto.reconstruct([shards[0], shards[1]], "correct-horse-battery-staple")
  ).toThrow(/Not enough shards/);
});

// --------------------------------------------------------------------------
// Frozen golden decode vectors — the executable spec of the v0/v1 format.
// RELEASE BLOCKER: a failure means decode behavior changed (see FORMAT.md).
// --------------------------------------------------------------------------
describe("frozen golden decode vectors", () => {
  (["v0", "v1"] as const).forEach(version => {
    goldenVectors[version].forEach(vec => {
      test(`${version} · ${vec.name} decodes to the frozen plaintext`, () => {
        const shards = vec.shards
          .slice(0, vec.required)
          .map(s => crypto.parse(s));
        expect(crypto.reconstruct(shards, vec.passphrase)).toBe(vec.expected);
      });
    });
  });

  test("v1 · ascii decodes from every 2-of-3 subset", () => {
    const vec = goldenVectors.v1.find(v => v.name === "ascii")!;
    const p = vec.shards.map(s => crypto.parse(s));
    [[0, 1], [0, 2], [1, 2], [1, 0], [2, 0], [2, 1]].forEach(([i, j]) => {
      expect(crypto.reconstruct([p[i], p[j]], vec.passphrase)).toBe(vec.expected);
    });
  });

  test("wrong passphrase fails closed on a frozen vector", () => {
    const vec = goldenVectors.v1.find(v => v.name === "ascii")!;
    const shards = vec.shards.slice(0, vec.required).map(s => crypto.parse(s));
    expect(() => crypto.reconstruct(shards, "wrong-passphrase")).toThrow(
      "Unable to decrypt the secret"
    );
  });

  test("a tampered nonce fails closed via the AEAD", () => {
    const vec = goldenVectors.v1.find(v => v.name === "ascii")!;
    const shards = vec.shards.slice(0, vec.required).map(s => crypto.parse(s));
    // Flip one base64 char of the nonce on every shard (so the cross-shard
    // nonce-equality check still passes). Wrong nonce ⇒ Poly1305 rejects.
    const n = shards[0].nonce;
    const bad = n.slice(0, 4) + (n[4] === "A" ? "B" : "A") + n.slice(5);
    shards.forEach(s => (s.nonce = bad));
    expect(() => crypto.reconstruct(shards, vec.passphrase)).toThrow(
      "Unable to decrypt the secret"
    );
  });

  test("a tampered share fails closed (throws, never wrong plaintext)", () => {
    const vec = goldenVectors.v1.find(v => v.name === "ascii")!;
    const shards = vec.shards.slice(0, vec.required).map(s => crypto.parse(s));
    // Corrupt a byte in the share body. Depending on which region is hit this
    // is caught either by secrets.js (invalid share) or by Poly1305 — both are
    // fail-closed. The guarantee under test is "throws, never returns garbage".
    const d = shards[0].data;
    shards[0].data = d.slice(0, 2) + (d[2] === "A" ? "B" : "A") + d.slice(3);
    expect(() => crypto.reconstruct(shards, vec.passphrase)).toThrow();
  });
});

// --------------------------------------------------------------------------
// parse() and version-dispatch robustness — lock the fail-closed behavior the
// security review verified by hand against adversarial / malformed shard input.
// --------------------------------------------------------------------------
describe("parse() and version dispatch robustness", () => {
  test("malformed JSON throws", () => {
    expect(() => crypto.parse("not json at all")).toThrow();
  });

  test("missing version field defaults to 0", () => {
    const p = crypto.parse('{"t":"x","r":2,"d":"80aa","n":"bb"}');
    expect(p.version).toBe(0);
  });

  test("explicit version field is read", () => {
    expect(crypto.parse('{"v":1,"t":"x","r":2,"d":"8Aa","n":"bb"}').version).toBe(
      1
    );
  });

  test("unsupported version fails closed", () => {
    const shards: Shard[] = [
      { version: 2, title: "t", requiredShards: 2, data: "x", nonce: "n" },
      { version: 2, title: "t", requiredShards: 2, data: "y", nonce: "n" }
    ];
    expect(() => crypto.reconstruct(shards, "p")).toThrow(
      "Version is not supported!"
    );
  });

  test("mismatched versions among shards fail closed", () => {
    const shards: Shard[] = [
      { version: 0, title: "t", requiredShards: 2, data: "x", nonce: "n" },
      { version: 1, title: "t", requiredShards: 2, data: "y", nonce: "n" }
    ];
    expect(() => crypto.reconstruct(shards, "p")).toThrow(/Versions mismatch/);
  });

  test("mismatched required-shards counts fail closed", () => {
    const shards: Shard[] = [
      { version: 1, title: "t", requiredShards: 2, data: "x", nonce: "n" },
      { version: 1, title: "t", requiredShards: 3, data: "y", nonce: "n" }
    ];
    expect(() => crypto.reconstruct(shards, "p")).toThrow(
      /Mismatching min shards/
    );
  });
});

// --------------------------------------------------------------------------
// Encode/decode round-trips — gap coverage beyond the cases above, exercising
// the share() encode path with fresh randomness and non-contiguous subsets.
// --------------------------------------------------------------------------
describe("encode/decode round-trips (gap coverage)", () => {
  test("1024-char multibyte secret round-trips at 3-of-5", () => {
    const secret = "🍌".repeat(8) + "Z".repeat(1000);
    const shards = crypto
      .share(secret, "Big", "pp", 5, 3)
      .slice(0, 3)
      .map(s => crypto.parse(s));
    expect(crypto.reconstruct(shards, "pp")).toBe(secret);
  });

  test("JSON-breaking characters round-trip", () => {
    const secret = 'quotes " backslash \\ newline \n tab \t brace }';
    const shards = crypto
      .share(secret, 'Tricky "title"', "pp", 3, 2)
      .slice(0, 2)
      .map(s => crypto.parse(s));
    expect(crypto.reconstruct(shards, "pp")).toBe(secret);
  });

  test("5-of-9 split round-trips from a non-contiguous minimal subset", () => {
    const secret = "five of nine";
    const shards = crypto.share(secret, "Nine", "pp", 9, 5);
    const subset = [shards[8], shards[6], shards[4], shards[2], shards[0]].map(s =>
      crypto.parse(s)
    );
    expect(crypto.reconstruct(subset, "pp")).toBe(secret);
  });
});
