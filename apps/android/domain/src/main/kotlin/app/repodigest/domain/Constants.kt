// data-model.md "Constants", mirroring libs/domain/src/constants.ts.
package app.repodigest.domain

import java.time.ZoneId

const val DEFAULT_WEIGHT = 1.0
const val TAG_SLOTS = 9
const val WILDCARD_SLOTS = 1

/** Cards per batch: the digest, and each extra batch the user can ask for (FR-005b). */
const val BATCH_SIZE = TAG_SLOTS + WILDCARD_SLOTS

val SINGAPORE: ZoneId = ZoneId.of("Asia/Singapore")
