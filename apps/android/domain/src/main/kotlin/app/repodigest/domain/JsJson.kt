package app.repodigest.domain

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.math.BigDecimal

/**
 * `JSON.stringify(sortKeys(value), null, 2)` exactly as JavaScript writes it, so a file the app writes is
 * byte-identical to the one the pipeline or the old PWA wrote for the same data.
 *
 * Three JavaScript details matter: keys are sorted, except that integer-like keys (repo ids) come first in
 * numeric order, as JS objects always iterate them; whole doubles print without ".0"; and strings escape only
 * quotes, backslashes and control characters.
 */
object JsJson {
    fun stringify(element: JsonElement): String = StringBuilder().also { write(element, it, "") }.toString()

    private fun write(element: JsonElement, out: StringBuilder, indent: String) {
        when (element) {
            is JsonNull -> out.append("null")
            is JsonPrimitive -> if (element.isString) quote(element.content, out) else out.append(number(element.content))
            is JsonArray -> {
                if (element.isEmpty()) return run { out.append("[]") }
                val inner = "$indent  "
                out.append("[\n")
                element.forEachIndexed { i, item ->
                    out.append(inner)
                    write(item, out, inner)
                    out.append(if (i < element.size - 1) ",\n" else "\n")
                }
                out.append(indent).append(']')
            }
            is JsonObject -> {
                if (element.isEmpty()) return run { out.append("{}") }
                val inner = "$indent  "
                val keys = jsKeyOrder(element.keys)
                out.append("{\n")
                keys.forEachIndexed { i, key ->
                    out.append(inner)
                    quote(key, out)
                    out.append(": ")
                    write(element.getValue(key), out, inner)
                    out.append(if (i < keys.size - 1) ",\n" else "\n")
                }
                out.append(indent).append('}')
            }
        }
    }

    /** Sorted by UTF-16 code units (Array#sort), then integer-like keys hoisted in numeric order. */
    fun jsKeyOrder(keys: Collection<String>): List<String> {
        val (indices, names) = keys.sorted().partition(::isArrayIndex)
        return indices.sortedBy { it.toLong() } + names
    }

    private fun isArrayIndex(key: String): Boolean =
        key.isNotEmpty() && key.length <= 10 && key.all { it in '0'..'9' } && (key == "0" || key[0] != '0') &&
            key.toLong() < 4294967295L

    private fun number(content: String): String {
        if (content == "true" || content == "false") return content
        if (INTEGER.matches(content)) return if (content == "-0") "0" else content
        val d = content.toDoubleOrNull() ?: return content
        if (d == Math.floor(d) && Math.abs(d) < 1e21) return BigDecimal(d).toBigInteger().toString()
        return jsDouble(d)
    }

    /** Shortest round-trip digits, as JS Number#toString prints them for everyday magnitudes. */
    private fun jsDouble(d: Double): String {
        val s = d.toString()
        if (!s.contains('E')) return s
        val bd = BigDecimal(s)
        val abs = Math.abs(d)
        return if (abs >= 1e-6 && abs < 1e21) bd.stripTrailingZeros().toPlainString() else {
            val (mantissa, exp) = s.split('E')
            val m = mantissa.removeSuffix(".0")
            val e = exp.toInt()
            "${m}e${if (e > 0) "+" else ""}$e"
        }
    }

    private val INTEGER = Regex("-?[0-9]+")

    private fun quote(s: String, out: StringBuilder) {
        out.append('"')
        for ((i, c) in s.withIndex()) {
            val lone = (c.isHighSurrogate() && !(i + 1 < s.length && s[i + 1].isLowSurrogate())) ||
                (c.isLowSurrogate() && !(i > 0 && s[i - 1].isHighSurrogate()))
            when {
                lone -> out.append("\\u").append(String.format("%04x", c.code))
                c == '"' -> out.append("\\\"")
                c == '\\' -> out.append("\\\\")
                c == '\b' -> out.append("\\b")
                c == '\u000C' -> out.append("\\f")
                c == '\n' -> out.append("\\n")
                c == '\r' -> out.append("\\r")
                c == '\t' -> out.append("\\t")
                c < ' ' -> out.append("\\u").append(String.format("%04x", c.code))
                else -> out.append(c)
            }
        }
        out.append('"')
    }
}
