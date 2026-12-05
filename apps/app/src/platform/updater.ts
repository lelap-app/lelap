// Android implementation. The web app updates itself through its host.
import { selfUpdates } from '@lelap/updater';

export * from '@lelap/updater';

/**
 * Off in the F-Droid and Play builds, where the store installs updates. Asked of the installed app,
 * not of `distribution`: an over-the-air bundle built as the direct build also reaches Play builds.
 */
export const SELF_UPDATES = selfUpdates();
