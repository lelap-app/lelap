package app.lelap.updater

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SelfUpdatesTest {
  private val direct = arrayOf("android.permission.INTERNET", SelfUpdates.INSTALL_PERMISSION)
  private val store = arrayOf("android.permission.INTERNET")

  @Test fun directBuildUpdatesItself() {
    assertTrue(SelfUpdates.allowed(direct, null))
    assertTrue(SelfUpdates.allowed(direct, "com.google.android.packageinstaller"))
  }

  @Test fun buildWithoutThePermissionDoesNot() {
    assertFalse(SelfUpdates.allowed(store, null))
    assertFalse(SelfUpdates.allowed(null, null))
  }

  @Test fun installFromPlayDoesNot() {
    assertFalse(SelfUpdates.allowed(direct, "com.android.vending"))
  }
}
