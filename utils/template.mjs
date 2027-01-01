/**
 * @fileoverview HTML template rendering utility for axe-auto-reporter
 */

/**
 * Replaces {{NAME}} placeholders in a single pass.
 * Values are inserted literally: "$" sequences are not treated as replacement
 * patterns, and placeholder-like text inside a value is not expanded.
 * @param {string} template - Template containing {{NAME}} placeholders
 * @param {Object.<string, string>} values - Values keyed by placeholder name
 * @returns {string} Rendered template (unknown placeholders are left as is)
 */
export const renderTemplate = (template, values) =>
    template.replace(/\{\{(\w+)\}\}/g, (placeholder, name) =>
        Object.hasOwn(values, name) ? values[name] : placeholder
    );
