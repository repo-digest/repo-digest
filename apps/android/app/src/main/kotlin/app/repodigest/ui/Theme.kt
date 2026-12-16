// Adventurers' Guild theme: a candlelit tavern wall of dark wood, with quests and ledgers on parchment.
// One palette for every system mode: parchment carries the content, so contrast never depends on the OS.
package app.repodigest.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import app.repodigest.R

object Guild {
    val wood950 = Color(0xFF120A05)
    val wood900 = Color(0xFF1B110A)
    val wood850 = Color(0xFF22160D)
    val wood800 = Color(0xFF2C1C11)
    val wood700 = Color(0xFF3D2717)
    val wood600 = Color(0xFF5B3B22)

    val parch50 = Color(0xFFFCF5E1)
    val parch100 = Color(0xFFF3E5C3)
    val parch200 = Color(0xFFE7D3A5)
    val parch300 = Color(0xFFD6B97F)
    val parchEdge = Color(0xFFA8824A)

    val ink = Color(0xFF2B1B0F)
    val inkSoft = Color(0xFF5E4329)
    val onWood = Color(0xFFF3E4C4)
    val onWoodSoft = Color(0xFFC8AD86)

    val gold200 = Color(0xFFFBE7AD)
    val gold300 = Color(0xFFF5D47E)
    val gold400 = Color(0xFFE6B652)
    val gold500 = Color(0xFFC8932C)
    val gold600 = Color(0xFFA2741C)
    val gold700 = Color(0xFF6E4C10)

    val crimson400 = Color(0xFFD0584A)
    val crimson500 = Color(0xFFA3342A)
    val crimson600 = Color(0xFF80241D)
    val crimson700 = Color(0xFF5C1813)

    val emerald400 = Color(0xFF5FB281)
    val emerald500 = Color(0xFF2F7A4C)
    val emerald600 = Color(0xFF215A37)
    val emerald700 = Color(0xFF163F26)

    val arcane200 = Color(0xFFE4D9FF)
    val arcane500 = Color(0xFF7A55D8)
    val arcane700 = Color(0xFF3E2780)

    val link = Color(0xFF24507E)
}

private fun variable(id: Int, weight: Int, style: FontStyle = FontStyle.Normal) =
    Font(id, FontWeight(weight), style, variationSettings = FontVariation.Settings(FontVariation.weight(weight)))

val Cinzel = FontFamily(variable(R.font.cinzel, 400), variable(R.font.cinzel, 600), variable(R.font.cinzel, 700), variable(R.font.cinzel, 900))

val CrimsonPro = FontFamily(
    variable(R.font.crimson_pro, 400), variable(R.font.crimson_pro, 600), variable(R.font.crimson_pro, 700),
    variable(R.font.crimson_pro_italic, 400, FontStyle.Italic), variable(R.font.crimson_pro_italic, 600, FontStyle.Italic),
)

/** Repo names are case-sensitive identifiers, and Cinzel has no lowercase, so they're set in the body face. */
val RepoName = TextStyle(fontFamily = CrimsonPro, fontWeight = FontWeight.Bold, fontSize = 23.sp, lineHeight = 28.sp)

private val body = TextStyle(fontFamily = CrimsonPro, fontSize = 17.sp, lineHeight = 24.sp)

private val typography = Typography(
    displaySmall = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 34.sp),
    headlineSmall = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 24.sp, lineHeight = 30.sp),
    titleLarge = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 20.sp, lineHeight = 25.sp),
    titleMedium = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 21.sp),
    labelLarge = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp, letterSpacing = 0.5.sp),
    labelMedium = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 1.5.sp),
    labelSmall = TextStyle(fontFamily = Cinzel, fontWeight = FontWeight.Bold, fontSize = 11.sp, lineHeight = 14.sp, letterSpacing = 1.sp),
    bodyLarge = body.copy(fontSize = 18.sp, lineHeight = 25.sp),
    bodyMedium = body,
    bodySmall = body.copy(fontSize = 15.sp, lineHeight = 20.sp),
)

private val colors = darkColorScheme(
    primary = Guild.gold400,
    onPrimary = Guild.ink,
    secondary = Guild.emerald500,
    onSecondary = Guild.parch50,
    error = Guild.crimson400,
    background = Guild.wood900,
    onBackground = Guild.onWood,
    surface = Guild.parch100,
    onSurface = Guild.ink,
    surfaceVariant = Guild.parch200,
    onSurfaceVariant = Guild.inkSoft,
    outline = Guild.parchEdge,
    surfaceContainer = Guild.wood850,
    surfaceContainerHigh = Guild.parch50,
)

@Composable
fun GuildTheme(content: @Composable () -> Unit) = MaterialTheme(colorScheme = colors, typography = typography, content = content)
