function getSecureRandomInt(maxExclusive: number): number {
  const buf = new Uint32Array(1);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
    return buf[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function generateChallengeCode(): string {
  const length = 4 + getSecureRandomInt(3);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String(getSecureRandomInt(10));
  }
  return out;
}

export function randomHex(bytes = 20): string {
  const arr = new Uint8Array(bytes);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i += 1) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return (
    "0x" +
    Array.from(arr)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}
