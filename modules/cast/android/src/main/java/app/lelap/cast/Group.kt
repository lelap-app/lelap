// Several speakers playing as one, kept in step with the first.
package app.lelap.cast

import android.util.Log
import java.util.concurrent.Callable
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs

/**
 * Keeps the other speakers of a group in step with the first, which [RemoteSession] follows (M78).
 * Each speaker fetches and buffers the file itself, over its own protocol, so they start a little
 * apart and drift; a speaker more than [DRIFT_MS] off is moved to the first one's place, plus what
 * it learnt it loses on a seek. Pure: [GroupRenderer] runs the actions.
 */
class GroupSync(private val clock: () -> Long) {
  sealed interface Action {
    val follower: Int

    /** [driftMs]: how far ahead of the first speaker the follower was (behind when negative). */
    data class Seek(override val follower: Int, val positionMs: Long, val driftMs: Long) : Action
    data class Play(override val follower: Int) : Action
    data class Pause(override val follower: Int) : Action
  }

  private class Follower {
    var actedAt = Long.MIN_VALUE / 2
    var seekedAt = Long.MIN_VALUE / 2

    /** How far ahead of the first speaker a seek aims, for the time the follower takes to resume. */
    var leadMs = 0L
  }

  private val followers = mutableMapOf<Int, Follower>()
  private var holdUntil = Long.MIN_VALUE / 2

  /** A follower left the group; the number goes with it. */
  fun forget(follower: Int) {
    followers.remove(follower)
  }

  /** A follower joined while the group plays (M125): it gets a moment to load before it is judged. */
  fun joined(follower: Int) {
    followers.getOrPut(follower, ::Follower).actedAt = clock()
  }

  /** The whole group was just told to play, pause, seek or load: statuses lag it for a moment. */
  fun commanded() {
    holdUntil = clock() + COOLDOWN_MS
  }

  /** The first speaker's status and each follower's (null when it gave none); what to tell them. */
  fun onStatuses(leader: RendererStatus, statuses: Map<Int, RendererStatus?>): List<Action> {
    val now = clock()
    if (now < holdUntil) return emptyList()
    val actions = mutableListOf<Action>()
    for ((i, status) in statuses) {
      status ?: continue
      val f = followers.getOrPut(i, ::Follower)
      if (now - f.actedAt < COOLDOWN_MS) continue
      val action = when (leader.state) {
        PlayState.PLAYING -> when (status.state) {
          // It missed a Play, or the listener paused it on the speaker; the group plays as one.
          PlayState.PAUSED -> Action.Play(i)
          PlayState.PLAYING -> {
            val drift = status.positionMs - leader.positionMs
            if (abs(drift) <= DRIFT_MS) {
              null
            } else {
              // Still off soon after a seek: the seek itself cost that much, so aim further ahead.
              if (now - f.seekedAt < LEARN_WINDOW_MS) f.leadMs = (f.leadMs - drift).coerceIn(0L, MAX_LEAD_MS)
              f.seekedAt = now
              Action.Seek(i, leader.positionMs + f.leadMs, drift)
            }
          }
          else -> null
        }
        PlayState.PAUSED -> if (status.state == PlayState.PLAYING) Action.Pause(i) else null
        else -> null
      }
      if (action != null) {
        f.actedAt = now
        actions += action
      }
    }
    return actions
  }

  companion object {
    /** Further apart than this is heard as an echo between rooms; closer is left alone. */
    const val DRIFT_MS = 1_000L

    /** A follower gets a moment to settle after it was told something. */
    const val COOLDOWN_MS = 8_000L
    const val LEARN_WINDOW_MS = 30_000L
    const val MAX_LEAD_MS = 4_000L
  }
}

/** Each speaker's new volume when the group's goes to [level]: the first one's at [level], the rest in proportion. */
fun groupVolumes(level: Float, volumes: List<Float?>): List<Float> {
  val target = level.coerceIn(0f, 1f)
  val first = volumes.firstOrNull()
  if (first == null || first <= 0f) return volumes.map { target }
  val factor = target / first
  return volumes.mapIndexed { i, v -> if (i == 0 || v == null) target else (v * factor).coerceIn(0f, 1f) }
}

/**
 * Several speakers, of any protocols, as one [Renderer] (M78). The first plays the part of the
 * receiver: its status is the group's, so [RemoteSession] follows it. Commands go to all at once;
 * a follower that fails, goes away or stops answering leaves the group, and the rest play on.
 *
 * The leader is called on the caller's thread (the cast thread). Each follower has a thread of
 * its own, so its calls still run one at a time and in order, as every [Renderer] expects.
 */
class GroupRenderer(
  first: Renderer,
  followers: List<Renderer>,
  clock: () -> Long,
  /** For `adb logcat -s LelapCast`: numbers only. */
  private val log: (String) -> Unit = { Log.i(TAG, it) },
  /** A follower left by itself (lost, failed, silent), not through [remove]. */
  private val onLeft: (Renderer) -> Unit = {},
) : Renderer {
  private class Member(val number: Int, val renderer: Renderer) {
    val thread: ExecutorService = Executors.newSingleThreadExecutor { Thread(it, "lelap-cast-group").apply { isDaemon = true } }

    @Volatile
    var volume: Float? = null

    /** Polls in a row it gave no status for. */
    var silent = 0

    /**
     * What it still has to do since it joined: its catch-up and the commands given meanwhile. The
     * group doesn't wait for those, and its polls wait behind them, which isn't silence.
     */
    val behind = AtomicInteger()

    val catchingUp: Boolean
      get() = behind.get() > 0

    /** Counts the loads it was told, so one a newer load replaced can be left out. */
    val loads = AtomicInteger()

    /** Done once it plays or left: for whoever waits for it to join. */
    val joined = CompletableFuture<Unit>()
  }

  /**
   * How far the receivers' volumes are lowered by a fade or the bedtime routine, 1 for not (M125).
   * A speaker that joins is lowered as much; one taken out gets its volume back before it stops.
   */
  @Volatile
  var scale: Float = 1f

  // The speaker whose status is the group's; another takes over when it leaves (M139).
  @Volatile
  private var leader: Renderer = first

  private val members = CopyOnWriteArrayList(followers.mapIndexed { i, r -> Member(i, r) })
  private val sync = GroupSync(clock)
  private var leaderVolume: Float? = null

  // Numbers are never reused, so GroupSync never mixes up a speaker that left with one that joined.
  private var nextNumber = followers.size

  /** The speakers still in the group besides the first. */
  val followerCount: Int
    get() = members.size

  /** What a speaker that joins knows of the group while it catches up. */
  interface CatchUp {
    /**
     * The group loaded something newer meanwhile, such as after a seek, which the speaker loads
     * next: what is left of the catch-up isn't worth doing, and its failing is no reason to leave.
     */
    val replaced: Boolean

    /** It plays, if not yet in step: whoever waits for it to join can stop waiting. */
    fun plays()
  }

  /** A follower's protocol client said it lost its speaker. */
  fun drop(renderer: Renderer) {
    val member = members.firstOrNull { it.renderer === renderer } ?: return
    leave(member, "lost")
  }

  /**
   * A speaker joins the group as it plays (M125). [catchUp] (a load at the leader's place) runs on
   * its thread first; the future fails when it did, and the speaker then leaves. Call it on the
   * thread the leader is called on.
   */
  fun add(renderer: Renderer, catchUp: ((Renderer, CatchUp) -> Unit)?): Future<Unit>? {
    val member = Member(nextNumber++, renderer)
    synchronized(sync) { sync.joined(member.number) }
    // In the group before the load is queued, so nothing the group tells it overtakes the load.
    member.behind.incrementAndGet()
    members += member
    val progress = object : CatchUp {
      override val replaced: Boolean
        get() = member.loads.get() > 0

      override fun plays() {
        member.joined.complete(Unit)
      }
    }
    val queued = on(member) { r ->
      try {
        try {
          catchUp?.invoke(r, progress)
        } catch (e: Exception) {
          // The stream it was loading may be gone because of the newer load.
          if (!progress.replaced) throw e
        }
        // Lowered like the others while a fade or the bedtime routine holds them down.
        val lowered = scale
        if (lowered < 1f) {
          r.status().volume?.let { v ->
            r.setVolume(v * lowered)
            member.volume = v * lowered
          }
        }
      } catch (e: Exception) {
        leave(member, "failed", cause = e)
      } finally {
        member.behind.decrementAndGet()
        // Otherwise the load that replaced it says whether it joined.
        if (!progress.replaced) member.joined.complete(Unit)
      }
    }
    return if (queued == null) null else member.joined
  }

  /**
   * The leading speaker leaves (M139): the follower that joined first leads from here, [wrap]ped
   * as the caller needs it, and the old leader stops (at the volume it had before a fade) and is
   * let go. What was queued for the new leader runs first, then this thread calls it, so nothing
   * it was told is reordered. Returns the new leader as it was before [wrap], or null when no
   * speaker that already plays would be left. Call it on the thread the leader is called on.
   */
  fun handOver(wrap: (Renderer) -> Renderer): Renderer? {
    // One still loading after it joined may yet fail; it can't lead before it plays.
    val next = members.firstOrNull { !it.catchingUp } ?: return null
    members.remove(next)
    synchronized(sync) {
      sync.forget(next.number)
      // The others' places are judged against the new leader after a moment.
      sync.commanded()
    }
    try {
      next.thread.submit(Callable { }).get(COMMAND_WAIT_S, TimeUnit.SECONDS)
    } catch (e: Exception) {
      // Stuck on the network: it leads anyway, and its socket ends the stuck call.
    }
    next.thread.shutdown()
    val old = leader
    val oldVolume = leaderVolume
    leader = wrap(next.renderer)
    leaderVolume = next.volume
    val lowered = scale
    log("group: the leading speaker left, ${members.size + 1} left")
    Thread({
      if (lowered in 0.01f..0.999f && oldVolume != null) runCatching { old.setVolume((oldVolume / lowered).coerceIn(0f, 1f)) }
      runCatching { old.close() }
    }, "lelap-cast-leave").apply { isDaemon = true }.start()
    return next.renderer
  }

  /** The listener took a follower out of the group: it stops, and the rest play on. */
  fun remove(renderer: Renderer) {
    val member = members.firstOrNull { it.renderer === renderer } ?: return
    // It leaves at the volume it had before a fade or the bedtime routine lowered it.
    val lowered = scale
    val volume = member.volume
    if (lowered in 0.01f..0.999f && volume != null) {
      on(member) { r -> r.setVolume((volume / lowered).coerceIn(0f, 1f)) }
    }
    leave(member, "removed", notify = false)
  }

  private fun leave(member: Member, why: String, notify: Boolean = true, cause: Exception? = null) {
    if (!members.remove(member)) return
    synchronized(sync) { sync.forget(member.number) }
    if (notify) onLeft(member.renderer)
    // Last, so whoever waited for it to join finds it already gone.
    if (notify) {
      member.joined.completeExceptionally(cause ?: CastException("The speaker left: $why"))
    } else {
      member.joined.complete(Unit)
    }
    log("group: a speaker left ($why), ${members.size + 1} left")
    // Runs after whatever it was still doing; a call stuck on the network ends with the socket.
    runCatching { member.thread.execute { runCatching { member.renderer.close() } } }
    member.thread.shutdown()
  }

  private fun <T> on(member: Member, block: (Renderer) -> T): Future<T>? =
    try {
      member.thread.submit(Callable { block(member.renderer) })
    } catch (e: RejectedExecutionException) {
      null
    }

  /** A command for a speaker still catching up: it runs in turn, and no one waits for it (M150). */
  private fun inTurn(member: Member, loads: Boolean, block: (Renderer) -> Unit) {
    val load = if (loads) member.loads.incrementAndGet() else member.loads.get()
    member.behind.incrementAndGet()
    val queued = on(member) { r ->
      try {
        // Only the newest load matters; a slow speaker would fall further behind with each. One that
        // left in the meantime does nothing more.
        if (member in members && (!loads || load == member.loads.get())) block(r)
        if (loads && load == member.loads.get()) member.joined.complete(Unit)
      } catch (e: Exception) {
        // A command for what a newer load replaces may be refused: that load decides.
        if (load == member.loads.get()) leave(member, "failed", cause = e)
      } finally {
        // It is judged by its place only once it has had a moment after its last command.
        synchronized(sync) { if (member in members) sync.joined(member.number) }
        member.behind.decrementAndGet()
      }
    }
    if (queued == null) member.behind.decrementAndGet()
  }

  /**
   * Runs [block] on the leader here and on every follower alongside; a follower that throws leaves.
   * [loads] says that it loads something.
   */
  private fun all(loads: Boolean = false, block: (Renderer) -> Unit) {
    synchronized(sync) { sync.commanded() }
    val (late, ready) = members.partition { it.catchingUp }
    for (member in late) inTurn(member, loads, block)
    val pending = ready.map { m -> m to on(m, block) }
    try {
      block(leader)
    } finally {
      for ((member, future) in pending) {
        try {
          future?.get(COMMAND_WAIT_S, TimeUnit.SECONDS)
        } catch (e: Exception) {
          future?.cancel(true)
          leave(member, "failed")
        }
      }
    }
  }

  // A stream the phone renders (M134) can't be seeked on a speaker; its speakers start it together.
  @Volatile
  private var live = false

  override fun load(media: CastMedia, startMs: Long, autoplay: Boolean, speed: Float) {
    live = media.live
    all(loads = true) { it.load(media, startMs, autoplay, speed) }
  }

  override fun play() = all { it.play() }

  override fun pause() = all { it.pause() }

  override fun seek(positionMs: Long) = all { it.seek(positionMs) }

  override fun setSpeed(speed: Float) = all { it.setSpeed(speed) }

  override fun canPlayAt(speed: Float): Boolean = leader.canPlayAt(speed) && members.all { it.renderer.canPlayAt(speed) }

  override fun setVolume(level: Float) {
    val list = members.toList()
    val volumes = groupVolumes(level, listOf(leaderVolume) + list.map { it.volume })
    leader.setVolume(volumes[0])
    list.forEachIndexed { i, m -> on(m) { r -> r.setVolume(volumes[i + 1]) } }
  }

  override fun status(): RendererStatus {
    val list = members.toList()
    val polls = list.map { m -> m to on(m) { it.status() } }
    val status = leader.status()
    if (status.volume != null) leaderVolume = status.volume
    // A short wait: a speaker that went quiet must not slow the leader's poll for long.
    val statuses = polls.associate { (m, future) ->
      val s = try {
        future?.get(STATUS_WAIT_MS, TimeUnit.MILLISECONDS)
      } catch (e: Exception) {
        future?.cancel(true)
        null
      }
      if (s?.volume != null) m.volume = s.volume
      m.silent = if (s != null || m.catchingUp) 0 else m.silent + 1
      m.number to s
    }
    for (m in list) if (m.silent >= SILENT_POLLS) leave(m, "silent")
    val actions = synchronized(sync) { sync.onStatuses(status, statuses) }
    for (action in actions) {
      if (live && action is GroupSync.Action.Seek) continue
      val member = members.firstOrNull { it.number == action.follower } ?: continue
      // Queued behind the follower's other calls, so it never overtakes a newer command.
      on(member) { r ->
        when (action) {
          is GroupSync.Action.Seek -> r.seek(action.positionMs)
          is GroupSync.Action.Play -> r.play()
          is GroupSync.Action.Pause -> r.pause()
        }
      }
      if (action is GroupSync.Action.Seek) log("group: a speaker was ${action.driftMs} ms off")
    }
    return status
  }

  override fun close() {
    val list = members.toList()
    members.clear()
    for (m in list) {
      runCatching { m.thread.execute { runCatching { m.renderer.close() } } }
      m.thread.shutdown()
    }
    runCatching { leader.close() }
  }

  companion object {
    private const val TAG = "LelapCast"

    /** A follower slower than this to load or answer a command leaves rather than holding up the group. */
    const val COMMAND_WAIT_S = 25L
    const val STATUS_WAIT_MS = 1_500L

    /** About 10 s without a status from a follower: it is gone. */
    const val SILENT_POLLS = 8
  }
}
