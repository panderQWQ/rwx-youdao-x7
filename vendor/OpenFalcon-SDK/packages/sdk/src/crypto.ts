// SPDX-License-Identifier: MIT
import type { CryptoAlgorithm, CryptoEncoding, VirtualUri } from "@openfalcon/types";
import { getNativeModule } from "./native.js";

function cryptoMod(): any {
  const m = getNativeModule("crypto");
  if (!m) throw new Error("[OpenFalcon SDK] Native 'crypto' module unavailable");
  return m;
}

export type HashInput = string | ArrayBuffer | Uint8Array;

export interface HashBuilder {
  update(chunk: HashInput): HashBuilder;
  digest(encoding?: CryptoEncoding): string | Uint8Array;
}

export function createHash(algorithm: CryptoAlgorithm): HashBuilder {
  const c = cryptoMod();
  const h = typeof c.createHash === "function" ? c.createHash(algorithm) : new c(algorithm);
  const builder: HashBuilder = {
    update(chunk: HashInput): HashBuilder {
      h.update(chunk);
      return builder;
    },
    digest(encoding: CryptoEncoding = "hex"): string | Uint8Array {
      const out = h.digest(encoding);
      if (encoding === "buffer") {
        if (out instanceof Uint8Array) return out;
        if (out instanceof ArrayBuffer) return new Uint8Array(out);
      }
      return String(out);
    },
  };
  return builder;
}

export function md5(input: HashInput, encoding: CryptoEncoding = "hex"): string | Uint8Array {
  if (encoding === "hex") {
    return String(cryptoMod().md5(input));
  }
  return createHash("md5").update(input).digest(encoding);
}

export function sha1(input: HashInput, encoding: CryptoEncoding = "hex"): string | Uint8Array {
  const out = cryptoMod().sha1(input, encoding);
  if (encoding === "buffer") {
    return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
  }
  return String(out);
}

export function sha256(input: HashInput, encoding: CryptoEncoding = "hex"): string | Uint8Array {
  const out = cryptoMod().sha256(input, encoding);
  if (encoding === "buffer") {
    return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
  }
  return String(out);
}

export function hmacSha256(
  key: HashInput,
  data: HashInput,
  encoding: CryptoEncoding = "hex"
): string | Uint8Array {
  const out = cryptoMod().hmacSha256(key, data, encoding);
  if (encoding === "buffer") {
    return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
  }
  return String(out);
}

export async function hashFile(
  uri: VirtualUri | string,
  algorithm: CryptoAlgorithm = "sha256"
): Promise<string> {
  return String(await cryptoMod().hashFile(uri, algorithm));
}

export function randomBytes(length: number): Uint8Array {
  const ab = cryptoMod().randomBytes(Math.max(0, Math.floor(length)));
  return ab instanceof Uint8Array ? ab : new Uint8Array(ab as ArrayBuffer);
}

export function randomUUID(): string {
  return String(cryptoMod().randomUUID());
}
