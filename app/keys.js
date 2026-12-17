// All key agreement and authenticated encryption happens in the user's browser.
const utf = new TextEncoder(),
  str = new TextDecoder();
const bytes = (value) => utf.encode(value);
const b64 = (data) => btoa(String.fromCharCode(...new Uint8Array(data)));
const raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const ec = { name: "ECDH", namedCurve: "P-256" };
const aes = { name: "AES-GCM", length: 256 };
const usages = ["encrypt", "decrypt"];
const sha = async (value) => crypto.subtle.digest("SHA-256", bytes(value));
async function encrypt(key, plain, context) {
  const iv = random(12);
  const cipher = await crypto.subtle.encrypt(
    { name: aes.name, iv, additionalData: bytes(context) },
    key,
    plain,
  );
  return b64(iv) + "." + b64(cipher);
}
async function decrypt(key, value, context) {
  const [iv, ct] = value.split(".");
  return crypto.subtle.decrypt(
    { name: aes.name, iv: raw(iv), additionalData: bytes(context) },
    key,
    raw(ct),
  );
}
async function wrapping(password, salt) {
  const base = await crypto.subtle.importKey(
    "raw",
    bytes(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: raw(salt), iterations: 600000 },
    base,
    aes,
    false,
    usages,
  );
}
export async function credential(user, password) {
  if (!crypto.subtle) throw Error("Open Roam over HTTPS to unlock encryption.");
  if (!password || password.length < 10 || password.length > 128)
    throw Error("Use a password of 10 to 128 characters.");
  // This login value is independently salted and scrypt-hashed on the server.
  const base = await crypto.subtle.importKey(
    "raw",
    bytes(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const salt = bytes("roam-login-v2:" + user.trim().toLowerCase());
  return b64(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
      base,
      256,
    ),
  );
}
export async function enroll(password) {
  const key = await crypto.subtle.generateKey(ec, true, ["deriveBits"]);
  const pub = b64(await crypto.subtle.exportKey("raw", key.publicKey));
  const salt = b64(random(24));
  const pkcs = await crypto.subtle.exportKey("pkcs8", key.privateKey);
  const box = await encrypt(
    await wrapping(password, salt),
    pkcs,
    "roam-key-v2:" + pub,
  );
  return { pub, salt, box };
}
export async function unlock(vault, password) {
  const data = await decrypt(
    await wrapping(password, vault.salt),
    vault.box,
    "roam-key-v2:" + vault.pub,
  );
  return crypto.subtle.importKey("pkcs8", data, ec, false, ["deriveBits"]);
}
export async function fingerprint(a, b) {
  return Array.from(new Uint8Array(await sha([a, b].sort().join(":"))), (v) =>
    v.toString(16).padStart(2, "0"),
  )
    .join("")
    .slice(0, 32)
    .toUpperCase()
    .match(/.{4}/g)
    .join(" ");
}
export function keyring(secret, me) {
  const cache = new Map();
  async function agree(peer) {
    const pub = await crypto.subtle.importKey(
      "raw",
      raw(peer.pub),
      ec,
      false,
      [],
    );
    const secretBits = await crypto.subtle.deriveBits(
      { name: "ECDH", public: pub },
      secret,
      256,
    );
    const base = await crypto.subtle.importKey(
      "raw",
      secretBits,
      "HKDF",
      false,
      ["deriveKey"],
    );
    const participants = [
      me.id + ":" + me.pub,
      peer.id + ":" + peer.pub,
    ].sort();
    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: bytes("roam-pair-v2"),
        info: bytes(JSON.stringify(participants)),
      },
      base,
      aes,
      false,
      usages,
    );
  }
  function key(peer) {
    if (!peer?.pub)
      throw Error("This friend needs to log in to enable encryption first.");
    const id = peer.id + peer.pub;
    if (!cache.has(id)) cache.set(id, agree(peer));
    return cache.get(id);
  }
  return {
    seal: async (peer, context, payload) =>
      encrypt(
        await key(peer),
        bytes(JSON.stringify(payload)),
        JSON.stringify(context),
      ),
    open: async (peer, context, box) =>
      JSON.parse(
        str.decode(
          await decrypt(await key(peer), box, JSON.stringify(context)),
        ),
      ),
  };
}
