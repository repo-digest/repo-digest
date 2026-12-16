package app.repodigest.receptionist

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import app.repodigest.domain.Mood
import java.io.File

/** Built without the licensed Live2D SDK: she's never Ready (see AvatarAssets), so this never draws. */
object Live2D {
    @Composable
    @Suppress("UNUSED_PARAMETER")
    fun Portrait(modelJson: File, mood: Mood, lineId: Int, talking: Boolean, animate: Boolean, onFail: (String) -> Unit, modifier: Modifier) = Unit
}
