# Banana Split — shard wire format (v0 & v1)

**Status:** normative, frozen-forever specification of the **existing** shard formats.
**Companion:** [`tests/unit/crypto.spec.ts`](./tests/unit/crypto.spec.ts) + [`tests/unit/fixtures/golden-vectors.json`](./tests/unit/fixtures/golden-vectors.json) are the *executable* form of this document.

> ## The prime directive (D1)
> Banana Split is meant for **decade-in, decade-out** use. **Every future version of this tool MUST decrypt every shard ever produced, bug-for-bug.** A regression here means lost fortunes. Everything described below is therefore **frozen forever**: it may be re-implemented but never changed. The golden vectors are release-blocking; a failing vector means decode behavior changed, and that is never acceptable.
>
> This spec exists so the formats can be re-implemented *from scratch* in 20 years even if the JavaScript ecosystem is unrecognizable.

There are two historical formats, `v0` and `v1`. The current encoder emits **only `v1`**; `v0` is decode-only (older shards in the wild). A future `v2` (binary, self-describing — see `V2_DESIGN.md`) is **out of scope here** and will be additive.

---

## 1. Shard envelope (both versions)

Each QR code encodes one shard as a UTF-8 **JSON object** string. Fields:

| field | v0 | v1 | meaning |
|-------|----|----|---------|
| `v`   | *(absent)* | `1` | format version. **Absent ⇒ 0** (`parsed.v \|\| 0`). |
| `t`   | string | string | the human title (also an input to the KDF salt — see §3). |
| `r`   | integer | integer | `requiredShards` — the Shamir threshold *k*. |
| `d`   | hex string | base36+base64 string | the encoded Shamir share (§2). |
| `n`   | hex string | base64 string | the 24-byte secretbox nonce. |

The encoder additionally escapes every code point `U+007F..U+FFFF` in the serialized JSON as a `\uXXXX` sequence (so the QR payload is pure ASCII). This affects only *encoding*; decode uses `JSON.parse`, which accepts both escaped and literal forms, so the escaping does not constrain decoders. (It must be preserved only when byte-stable **re-encoding** of historical vectors is desired.)

Version dispatch on read: legacy JSON shards begin with `{` (`0x7B`). A future binary `v2` shard will begin with a non-`{` magic, so `parse()` can dispatch cleanly.

---

## 2. The Shamir share (`d`)

Sharing is done by [`secrets.js-grempe@1.1.0`](https://github.com/grempe/secrets.js) with its **default configuration**: field **GF(2⁸)** (`bits = 8`, `radix = 16` hex), max **255** shares. A raw `secrets.js` share string is laid out as:

```
┌─1 char─┬─ idLen chars ─┬────── rest ──────┐
│ bits   │   share id    │   share data     │
│ base36 │   hex         │   hex            │
└────────┴───────────────┴──────────────────┘
```

- **char 0** — `bits` in base36. For the default GF(2⁸) this is the literal `'8'`.
- **share id** — the evaluation point (1..255), hex, with a fixed width `idLen = (2^bits − 1).toString(16).length`. For `bits = 8` that is `"ff".length = 2`, i.e. **2 hex chars** (`"01"`, `"02"`, …).
- **share data** — the remaining hex chars (the polynomial evaluation, same byte-length as the shared secret).

Worked example (a real v0 `d`): `801b7217fb76…` → `8` (GF(2⁸)) · `01` (share id 1) · `b7217fb76…` (data).

**`d` encoding differs by version:**

- **v0** — `d` is the raw `secrets.js` share string verbatim (`'8'` + 2-hex id + hex data).
- **v1** — `d` is `share[0] + base64(bytesOf(share.slice(1)))`: the leading bits char is kept as-is, and the *rest* of the share (id + data) is hex-decoded to bytes and re-encoded as base64. This is purely a size optimization (hex → base64). To recover the raw share for `combine()`: `share[0] + hex(base64Decode(d.slice(1)))`.

`secrets.js` `combine()` requires **≥ k** shares with consistent `bits`; it reconstructs by Lagrange interpolation over GF(2⁸). It tolerates being given *more* than k shares.

---

## 3. The crypto pipeline (identical for v0 & v1)

Given the secret string `S`, title `T`, passphrase `P`:

```
salt  = SHA-512( UTF-8(T) )                         # 64 bytes; tweetnacl nacl.hash
key   = scrypt( P, salt, N=2^15, r=8, p=1, dkLen=32 )   # scryptsy (scrypt over PBKDF2-HMAC-SHA256)
nonce = 24 random bytes                              # tweetnacl randomBytes (CSPRNG)
C     = secretbox( UTF-8(S), nonce, key )           # XSalsa20-Poly1305, tweetnacl
shares = secrets.share( hex(C), totalShards, requiredShards )   # GF(2^8)
```

Per-shard, `C` is **not** the thing shared directly — `hex(C)` is the input to `secrets.share`, so each share carries (a Shamir image of) the full ciphertext. The nonce is identical across all shards of one secret and stored in every shard's `n`.

Constants — **frozen**:
- KDF = **scrypt**, `N = 2^15 = 32768`, `r = 8`, `p = 1`, `dkLen = 32` (⇒ 32 MiB, 32-byte key). `scryptsy`'s signature is positional: `scrypt(key, salt, N, r, p, dkLen)`.
- Salt = **SHA-512 of the UTF-8 bytes of the (parsed) title**. Deterministic and public by design.
- Cipher = **NaCl `secretbox`** = XSalsa20-Poly1305, 24-byte nonce, 32-byte key. Authenticated: wrong key / tampered ciphertext / tampered nonce ⇒ `secretbox.open` returns `null` ⇒ decode throws **"Unable to decrypt the secret"** (fail-closed).

---

## 4. Decode algorithm

Read `k = r` consistent shards (the app also cross-checks that `t`, `n`, `v`, `r` agree across the supplied shards and fails closed otherwise).

**v0** (`reconstruct` case 0):
```
ciphertextHex = secrets.combine( shards.map(s => s.d) )    # d is the raw share string
C     = bytes(ciphertextHex)                                # dehexify
nonce = bytes(s.n)                                          # n is hex  → dehexify
salt  = SHA-512( UTF-8(s.t) )
key   = scrypt( P, salt, 2^15, 8, 1, 32 )
S     = UTF-8-decode( secretbox.open(C, nonce, key) )       # null ⇒ throw "Unable to decrypt the secret"
```

**v1** (`reconstruct` case 1) — identical except for two encodings:
```
rawShare_i  = s_i.d[0] + hex( base64Decode( s_i.d.slice(1) ) )   # rebuild raw secrets.js share
ciphertextHex = secrets.combine( rawShare_i … )
nonce = base64Decode( s.n )                                       # n is base64
# salt / scrypt / secretbox.open : same as v0
```

---

## 5. Frozen quirks & invariants (do NOT "fix")

- **`Buffer.from(salt)` vs `Buffer.from(salt.buffer)`.** The encrypt path builds the scrypt key from `Buffer.from(salt)`; the decrypt path from `Buffer.from(salt.buffer)`. These are byte-identical **only because** `nacl.hash` returns a freshly-allocated, exactly-64-byte `Uint8Array` (byteOffset 0, length == buffer length). It is **intentional and frozen** — the golden vectors pin the derived plaintext, so any accidental change is caught. Do not normalize it outside a deliberate, golden-vector-protected refactor.
- **Salt = SHA-512(title)** is deterministic and shared across same-titled backups. This is a known, accepted property (a v2 format may randomize the salt); it does **not** change the decode contract for v0/v1.
- **`secrets.js-grempe@1.1.0` share format** (GF(2⁸), leading base36 bits char, hex id of width `idLen`, hex data, and its `combine()` Lagrange math) is part of the format and must be reproduced bug-for-bug. This is the single most fragile external dependency; vendoring it is tracked as a follow-up (PR-9 in `PR_ROADMAP.md`).
- **scrypt and secretbox are standardized** algorithms — any correct implementation agrees byte-for-byte, so they are safe to re-implement (still guarded by the vectors).

---

## 6. Golden vectors — provenance

`tests/unit/fixtures/golden-vectors.json` holds frozen `(shards, passphrase) → expected plaintext` triples for both versions, covering: empty / ASCII / unicode+emoji / JSON-breaking control chars / 1024-char inputs, and thresholds 2-of-3, 3-of-5, 10-of-19 (larger splits like 128-of-255 are omitted — pure-JS scrypt × GF interpolation makes them slow; the format is identical, only the share count differs).

How they were minted (one-time, then frozen as literals):
- **v1 vectors** come directly from the production `crypto.share(...)`.
- **v0 vectors** are derived from the *same* v1 shards by re-encoding the identical underlying bytes (v0 stores hex where v1 stores base64, and drops the `v` field), so each v0/v1 pair shares byte-for-byte the same ciphertext, nonce and share polynomial.
- Every vector was validated through the real `crypto.reconstruct(...)` before being written.

Because `share()` uses a random nonce, regeneration is non-reproducible by design — the committed vectors are the contract; do not regenerate them casually.

---

## 7. Out of scope

`v2` (binary, self-describing header, erasure coding, base45 QR) is specified separately in `V2_DESIGN.md` and is **additive** — it will not alter anything in this document. v0/v1 decode stays frozen forever.
