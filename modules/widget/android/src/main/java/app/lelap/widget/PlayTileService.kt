// The Quick Settings tile: play or pause the current book.
package app.lelap.widget

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import app.lelap.text.NativeText

/** Quick Settings tile: play or pause the current book. A long press opens the player. */
class PlayTileService : TileService() {
  override fun onStartListening() {
    shown = this
    refresh()
  }

  override fun onStopListening() {
    if (shown === this) shown = null
  }

  override fun onDestroy() {
    if (shown === this) shown = null
    super.onDestroy()
  }

  private fun refresh() = render(Models.tile(NowPlayingSnapshot.read(this), NativeText.get(this)))

  override fun onClick() {
    // Flip at once; PlaybackService's broadcast then confirms the real state.
    render(Models.tappedTile(NowPlayingSnapshot.read(this), NativeText.get(this)))
    PlayerRemote.send(this, PlayerRemote.Action.PLAY_PAUSE)
  }

  private fun render(model: TileModel) {
    val tile = qsTile ?: return
    tile.state = if (model.state == TileState.ACTIVE) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
    tile.label = model.label
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) tile.subtitle = model.subtitle
    tile.contentDescription = "${model.label}, ${model.subtitle}"
    tile.updateTile()
  }

  companion object {
    // While Quick Settings is open. Android asks a tile for its state only as the panel opens
    // (requestListeningState is for tiles that declare ACTIVE_TILE), so a change reaches it here.
    // Set and read on the main thread.
    private var shown: PlayTileService? = null

    /** What plays changed: an open panel shows it at once. */
    fun refreshShown() {
      shown?.refresh()
    }
  }
}

/** Android sends a long press on the tile to this activity; it opens the player. */
class TileLongPressActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    startActivity(Links.playerIntent(this))
    finish()
  }
}
