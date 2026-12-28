// Guild-themed line icons, the same drawings as the retired web app's. They carry no content
// description of their own: most sit next to a text label, and an icon button brings its label.
package app.repodigest.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

private fun icon(name: String, vararg paths: String, filled: Boolean = false, stroke: Float = 1.75f): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
        for (d in paths) {
            if (filled) addPath(addPathNodes(d), fill = SolidColor(Color.Black))
            else addPath(
                addPathNodes(d), stroke = SolidColor(Color.Black), strokeLineWidth = stroke,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }
    }.build()

object GuildIcons {
    /** Quest scroll: today's board. */
    val Scroll = icon(
        "scroll", "M19 17V5a2 2 0 0 0-2-2H4",
        "M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3",
    )

    /** Treasure chest: the saved hoard. */
    val Chest = icon(
        "chest", "M4 11V9a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2", "M5 11h14a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z",
        "M11 9.5h2a.5.5 0 0 1 .5.5v3a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1-.5-.5v-3a.5.5 0 0 1 .5-.5z", "M8 5v6M16 5v6",
    )

    /** Guild pennant: your tags. */
    val Banner = icon("banner", "M6 21V3", "M6 4h12l-3 4 3 4H6")

    /** Field notes: the lessons. */
    val Notes = icon("notes", "M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.5 5-2 9-2v-14c-4 0-7 .5-9 2z", "M12 6.5v14")

    /** Guild crest: a shield with a sword. */
    val Crest = icon("crest", "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M12 5.5l1 1.5v6h-2V7z", "M9 13h6M12 13v3M11 17.25h2")
    val Skip = icon("skip", "M18 6 6 18M6 6l12 12")
    val Save = icon("save", "M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z")
    val Undo = icon("undo", "M9 14 4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11")
    val External = icon("external", "M15 3h6v6M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6")

    /** Four-point sparkle: the wildcard's magic. */
    val Sparkle = icon("sparkle", "M12 1.5l2.4 8.1 8.1 2.4-8.1 2.4-2.4 8.1-2.4-8.1L1.5 12l8.1-2.4z", filled = true)

    /** Ale tankard: the board is clear, time for the tavern. */
    val Tankard = icon(
        "tankard", "M5 8h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z", "M15 10h2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H15",
        "M4.5 8a2.5 2.5 0 0 1 1.8-4.2A3 3 0 0 1 11 3a2.6 2.6 0 0 1 4.5 2.5A1.6 1.6 0 0 1 15 8", "M8.5 12v6M11.5 12v6", stroke = 1.5f,
    )
    val Coin = icon("coin", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z", "M12 7.5l1.3 3 3.2.3-2.4 2.1.7 3.1L12 14.4 9.2 16l.7-3.1-2.4-2.1 3.2-.3z")
    val Chevron = icon("chevron", "M6 9l6 6 6-6")
    val More = icon("more", "M12 5v.01M12 12v.01M12 19v.01", stroke = 3f)
    val Search = icon("search", "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z", "M15.5 15.5 21 21")
    val Close = icon("close", "M17 7 7 17M7 7l10 10", stroke = 2f)
}
