// Before React starts: the plain http rule on every client React Native makes (fetch, images).
package app.lelap.netfs

import android.app.Application
import android.content.Context
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

class NetfsPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        PlainHttp.init(application)
        // A network interceptor sees each redirect before it is sent, not only the first address.
        OkHttpClientProvider.setOkHttpClientFactory {
          OkHttpClientProvider.createClientBuilder(application)
            .addNetworkInterceptor(PlainHttp.interceptor)
            .build()
        }
      }
    })
}
