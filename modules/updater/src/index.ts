// The JavaScript API of `@lelap/updater`: versions, permissions and installing a release.
import { NativeModule, requireNativeModule } from 'expo';

declare class LelapUpdaterModule extends NativeModule {
  versionCode(): number;
  selfUpdates(): boolean;
  canInstall(): boolean;
  lastError(): string | null;
  pickAbi(offered: string[]): string | null;
  openInstallSettings(): Promise<void>;
  install(url: string, sha256: string, size: number): Promise<void>;
}

const native = requireNativeModule<LelapUpdaterModule>('LelapUpdater');

/** This build's Android versionCode. */
export const versionCode = (): number => native.versionCode();

/**
 * Whether this install updates itself: only a build that declares the install permission, and not
 * one Play installed. Read from the installed app, since an over-the-air bundle is shared by the
 * direct and Play builds.
 */
export const selfUpdates = (): boolean => native.selfUpdates();

/** Whether the user has let Lelap install updates (Android's “unknown apps” setting). */
export const canInstall = (): boolean => native.canInstall();

export const lastError = (): string | null => native.lastError();

/** Which of a release's CPU types this phone installs (`Build.SUPPORTED_ABIS`), or null. */
export const pickAbi = (offered: string[]): string | null => native.pickAbi(offered);

export const openInstallSettings = (): Promise<void> => native.openInstallSettings();

/** Downloads the APK, checks it against the release's SHA-256 and size, then installs it. */
export const install = (url: string, sha256: string, size: number): Promise<void> =>
  native.install(url, sha256, size);
