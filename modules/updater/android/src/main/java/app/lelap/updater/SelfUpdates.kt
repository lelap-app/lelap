// Whether this install may update itself.
package app.lelap.updater

/** Whether this install may update itself. Pure, so it is tested on the JVM. */
object SelfUpdates {
  const val INSTALL_PERMISSION = "android.permission.REQUEST_INSTALL_PACKAGES"
  private const val PLAY = "com.android.vending"

  /**
   * Only a build that declares the install permission updates itself: the Play and F-Droid builds
   * leave it out. An install Play made is updated by Play, whatever the build.
   */
  fun allowed(requested: Array<String>?, installer: String?): Boolean =
    requested?.contains(INSTALL_PERMISSION) == true && installer != PLAY
}
