// The JavaScript API of `@lelap/netfs`: SMB and SFTP listing, host keys, add-ons' fetch and scrypt.
import { requireNativeModule } from 'expo';

/** A file below the listed folder: `path` is relative to it, `/`-separated. */
export type NetfsEntry = { path: string; size: number; modifiedAt: number };

/** An SFTP server's key, as `ssh-keygen -l` prints it (`SHA256:…`), and its type. */
export type HostKey = { fingerprint: string; algorithm: string };

/**
 * Error codes the promises reject with. A changed host key and a refused login stay refused;
 * a timeout or an unreachable server may pass.
 */
export const NETFS_ERRORS = {
  login: 'ERR_NETFS_LOGIN',
  hostKeyChanged: 'ERR_NETFS_HOST_KEY_CHANGED',
  hostKeyUnknown: 'ERR_NETFS_HOST_KEY_UNKNOWN',
  privateKey: 'ERR_NETFS_PRIVATE_KEY',
  notFound: 'ERR_NETFS_NOT_FOUND',
  denied: 'ERR_NETFS_DENIED',
  address: 'ERR_NETFS_ADDRESS',
  timeout: 'ERR_NETFS_TIMEOUT',
  unreachable: 'ERR_NETFS_UNREACHABLE',
} as const;

type LelapNetfsModule = {
  hostKey(uri: string): Promise<HostKey>;
  check(uri: string, headers: Record<string, string>): Promise<{ folders: number; files: number }>;
  list(uri: string, headers: Record<string, string>): Promise<NetfsEntry[]>;
  copyTo(uri: string, headers: Record<string, string>, path: string): Promise<void>;
  addonFetch(url: string, init: AddonFetchInit): Promise<AddonFetchAnswer>;
  setPlainHttpHosts(hosts: string[]): void;
  scrypt(
    password: Uint8Array,
    salt: Uint8Array,
    n: number,
    r: number,
    p: number,
    length: number,
  ): Promise<Uint8Array>;
};

/** A request of an add-on inside the app (`lelap.fetch`). */
export type AddonFetchInit = {
  method: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs: number;
  maxBytes: number;
  /** The address is one the listener typed, so it may be on the home network. */
  localNetwork: boolean;
};

export type AddonFetchAnswer = {
  status: number;
  url: string;
  text: string;
  /** Only `content-type`, `set-cookie`, `date` and `www-authenticate`. */
  headers: Record<string, string>;
};

/** Error codes `addonFetch` rejects with. */
export const ADDON_FETCH_ERRORS = {
  private: 'ERR_ADDON_PRIVATE',
  tooLarge: 'ERR_ADDON_TOO_LARGE',
} as const;

const native = requireNativeModule<LelapNetfsModule>('LelapNetfs');

/** Asks an SFTP server for its key and stops there: no login is sent. */
export function hostKey(uri: string): Promise<HostKey> {
  return native.hostKey(uri);
}

/** Reads only the folder at `uri`, to check the address and the login. */
export function check(
  uri: string,
  headers: Record<string, string>,
): Promise<{ folders: number; files: number }> {
  return native.check(uri, headers);
}

/** Every file below the folder at `uri`, up to 5,000 folders deep in all. */
export function list(uri: string, headers: Record<string, string>): Promise<NetfsEntry[]> {
  return native.list(uri, headers);
}

/** Copies one file, such as a folder's `cover.jpg`, to a path on the phone. */
export function copyTo(uri: string, headers: Record<string, string>, path: string): Promise<void> {
  return native.copyTo(uri, headers, path);
}

/**
 * `lelap.fetch` for add-ons inside the app: no cookies, no redirects followed, the answer capped,
 * and a host the add-on declared refused when it resolves to a private, loopback or link-local
 * address. Only `localNetwork` requests, to addresses the listener typed, may reach those.
 */
export function addonFetch(url: string, init: AddonFetchInit): Promise<AddonFetchAnswer> {
  return native.addonFetch(url, init);
}

/**
 * The hosts plain http may reach: the listener's servers on the home network. Every other http
 * address is refused in the native code, at each redirect too; kept for when the app is closed.
 */
export function setPlainHttpHosts(hosts: string[]): void {
  native.setPlainHttpHosts(hosts);
}

/** scrypt in native code, for sync's pairing codes: the same bytes as the JavaScript one, sooner. */
export function scrypt(
  password: Uint8Array,
  salt: Uint8Array,
  cost: { N: number; r: number; p: number; dkLen: number },
): Promise<Uint8Array> {
  return native.scrypt(password, salt, cost.N, cost.r, cost.p, cost.dkLen);
}
