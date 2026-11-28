package expo.modules.usagestats

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lee el tiempo en primer plano de cada app usando UsageStatsManager.
 * Bienestar digital no expone una API pública; esta es la fuente equivalente del sistema.
 */
class UsageStatsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // Se consulta desde antes del inicio para capturar la app que ya estaba abierta.
  private val lookBackMs = 3L * 60 * 60 * 1000

  override fun definition() = ModuleDefinition {
    Name("UsageStats")

    Function("hasPermission") {
      hasUsagePermission()
    }

    Function("openUsageSettings") {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    // Devuelve [{ packageName, appName, totalMs }] para el rango [startMs, endMs].
    AsyncFunction("getUsage") { startMs: Double, endMs: Double ->
      if (!hasUsagePermission()) {
        throw UsagePermissionException()
      }
      val totals = computeForeground(startMs.toLong(), endMs.toLong())
      totals.entries
        .filter { it.value >= 1000 && it.key != context.packageName }
        .sortedByDescending { it.value }
        .map { (pkg, ms) ->
          mapOf(
            "packageName" to pkg,
            "appName" to appLabel(pkg),
            "totalMs" to ms.toDouble()
          )
        }
    }
  }

  private fun hasUsagePermission(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun computeForeground(startMs: Long, endMs: Long): Map<String, Long> {
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usm.queryEvents(startMs - lookBackMs, endMs)
    val totals = HashMap<String, Long>()
    val event = UsageEvents.Event()

    var currentPkg: String? = null
    var currentStart = 0L

    fun close(at: Long) {
      val pkg = currentPkg ?: return
      val from = maxOf(currentStart, startMs)
      val to = minOf(at, endMs)
      if (to > from) {
        totals[pkg] = (totals[pkg] ?: 0L) + (to - from)
      }
      currentPkg = null
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val t = event.timeStamp
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          if (currentPkg != event.packageName) {
            close(t)
            currentPkg = event.packageName
            currentStart = t
          }
        }
        UsageEvents.Event.ACTIVITY_PAUSED,
        UsageEvents.Event.ACTIVITY_STOPPED -> {
          if (currentPkg == event.packageName) close(t)
        }
        UsageEvents.Event.SCREEN_NON_INTERACTIVE,
        UsageEvents.Event.KEYGUARD_SHOWN,
        UsageEvents.Event.DEVICE_SHUTDOWN -> close(t)
      }
    }
    close(minOf(System.currentTimeMillis(), endMs))
    return totals
  }

  private fun appLabel(pkg: String): String {
    return try {
      val pm = context.packageManager
      val info = pm.getApplicationInfo(pkg, 0)
      pm.getApplicationLabel(info).toString()
    } catch (e: PackageManager.NameNotFoundException) {
      pkg
    }
  }
}

class UsagePermissionException :
  expo.modules.kotlin.exception.CodedException("Falta el permiso de acceso a datos de uso")
