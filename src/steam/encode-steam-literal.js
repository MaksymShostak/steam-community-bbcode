// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Emit opaque Steam regions one fragment at a time so the caller can charge
 * its output budget before retaining them. Each opening bracket has its own
 * region and cannot form a closing delimiter with the adjacent literal run.
 * @param {string} value
 * @param {(fragment: string) => void} append
 */
export function emitSteamLiteral(value, append) {
  let start = 0;
  while (start < value.length) {
    const bracket = value.indexOf("[", start);
    const end = bracket === -1 ? value.length : bracket;
    if (end > start) {
      append("[noparse]");
      append(value.slice(start, end));
      append("[/noparse]");
    }
    if (bracket === -1) return;
    append("[noparse][[/noparse]");
    start = bracket + 1;
  }
}
