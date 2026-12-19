// Downloads, checks and installs an update of the app.
package app.lelap.updater

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import app.lelap.text.NativeText
import app.lelap.text.Reasons
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

class UpdateException(message: String) : CodedException(message)

private const val MAX_REDIRECTS = 8

/** Downloads a release APK, checks its SHA-256 and hands it to PackageInstaller. */
class UpdaterModule : Module() {
  companion object {
    /** The last failure PackageInstaller reported, for JavaScript to show. */
    @Volatile var lastError: String? = null
  }

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("LelapUpdater")

    Function("versionCode") {
      val info = context.packageManager.getPackageInfo(context.packageName, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toDouble()
      else @Suppress("DEPRECATION") info.versionCode.toDouble()
    }

    Function("selfUpdates") {
      val pm = context.packageManager
      val requested = pm.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions
      val installer =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          runCatching { pm.getInstallSourceInfo(context.packageName).installingPackageName }.getOrNull()
        } else {
          @Suppress("DEPRECATION") pm.getInstallerPackageName(context.packageName)
        }
      SelfUpdates.allowed(requested, installer)
    }

    Function("canInstall") {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()
    }

    Function("lastError") { lastError }

    Function("pickAbi") { offered: List<String> ->
      AbiChoice.pick(Build.SUPPORTED_ABIS.toList(), offered)
    }

    AsyncFunction("openInstallSettings") {
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}"),
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      (appContext.currentActivity ?: context).startActivity(intent)
    }

    // Blocking work on Expo's background queue: the download, the hash and the session copy.
    AsyncFunction("install") { url: String, sha256: String, size: Double ->
      val apk = File(context.cacheDir, "update.apk")
      download(url, apk, size.toLong())
      if (!Checksum.matches(apk, sha256, size.toLong())) {
        apk.delete()
        throw UpdateException(NativeText.t(context, "The download does not match the release. Try again."))
      }
      lastError = null
      startInstall(apk)
    }
  }

  private fun download(url: String, target: File, size: Long) {
    try {
      fetch(url, target, size)
    } catch (e: IOException) {
      target.delete()
      // Android's own messages follow the phone's language, so only a known kind of failure is named.
      throw UpdateException(
        if (e is Checksum.TooLarge) NativeText.t(context, "The download is larger than the release.")
        else Reasons.of(e, NativeText.get(context)) ?: NativeText.t(context, "The download failed."),
      )
    }
  }

  private fun fetch(url: String, target: File, size: Long) {
    var current = URL(url)
    repeat(MAX_REDIRECTS) {
      if (current.protocol != "https") throw UpdateException(NativeText.t(context, "Updates come only over https."))
      val c = current.openConnection() as HttpURLConnection
      c.instanceFollowRedirects = false
      c.connectTimeout = 30_000
      c.readTimeout = 60_000
      try {
        val code = c.responseCode
        if (code in 300..399) {
          current = URL(current, c.getHeaderField("Location") ?: throw UpdateException(NativeText.t(context, "The server answered HTTP {status} without an address to go to.", "status" to code)))
          return@repeat
        }
        if (code != 200) throw UpdateException(NativeText.t(context, "The server answered HTTP {status}.", "status" to code))
        c.inputStream.use { input -> target.outputStream().use { Checksum.copyLimited(input, it, size) } }
        return
      } finally {
        c.disconnect()
      }
    }
    throw UpdateException(NativeText.t(context, "The server sent the download through too many addresses."))
  }

  private fun startInstall(apk: File) {
    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
    val sessionId = installer.createSession(params)
    installer.openSession(sessionId).use { session ->
      session.openWrite("lelap.apk", 0, apk.length()).use { out ->
        apk.inputStream().use { it.copyTo(out) }
        session.fsync(out)
      }
      val intent = Intent(context, InstallResultReceiver::class.java)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or
        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
      session.commit(PendingIntent.getBroadcast(context, sessionId, intent, flags).intentSender)
    }
  }
}
