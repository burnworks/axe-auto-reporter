/**
 * @fileoverview Failure message extraction shared by the HTML and CSV reports
 */

/**
 * Collects the messages of every failed check on an axe-core result node
 * @param {Object} node - Node entry from an axe-core violation
 * @returns {string[]} Messages from the "any", "none" and "all" checks
 */
export const getFailureMessages = (node) =>
    [node?.any, node?.none, node?.all]
        .flatMap(checks => Array.isArray(checks) ? checks : [])
        .map(check => check?.message)
        .filter(Boolean);
