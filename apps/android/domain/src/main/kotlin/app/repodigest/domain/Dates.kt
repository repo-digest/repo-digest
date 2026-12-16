package app.repodigest.domain

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/** Calendar date in Singapore for an instant. */
fun sgDate(now: Instant): DigestDate = now.atZone(SINGAPORE).toLocalDate().toString()

/** Minutes since midnight in Singapore. */
fun sgMinutes(now: Instant): Int = now.atZone(SINGAPORE).let { it.hour * 60 + it.minute }

fun addDays(date: DigestDate, days: Long): DigestDate = LocalDate.parse(date).plusDays(days).toString()

/** Whole days from `from` to `to` (positive when `to` is later). */
fun daysBetween(from: DigestDate, to: DigestDate): Long = ChronoUnit.DAYS.between(LocalDate.parse(from), LocalDate.parse(to))

private val ISO_MILLIS = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

/** The instant as Date#toISOString writes it, so timestamps from every writer compare as strings. */
fun isoOf(instant: Instant): Iso = ISO_MILLIS.format(instant)
