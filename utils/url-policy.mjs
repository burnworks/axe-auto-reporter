/**
 * @fileoverview URL allow/block policy for axe-auto-reporter
 */

import { isIP } from 'node:net';

/**
 * Checks if an IP address falls within a CIDR range (supports both IPv4 and IPv6)
 * @param {string} ip - IP address to check
 * @param {string} cidr - CIDR notation (e.g., "192.168.0.0/16" or "2001:db8::/32")
 * @returns {boolean} True if IP is within range, false otherwise
 */
const isIpInCidr = (ip, cidr) => {
    try {
        const [network, prefixLength] = cidr.split('/');
        const prefix = parseInt(prefixLength, 10);

        const isIPv4 = network.includes('.') && !network.includes(':');
        const isIPv6 = network.includes(':');

        if (isIPv4) {
            const networkParts = network.split('.').map(Number);
            const ipParts = ip.split('.').map(Number);

            if (networkParts.length !== 4 || ipParts.length !== 4) return false;
            if (prefix < 0 || prefix > 32) return false;

            const networkBits = (networkParts[0] << 24) | (networkParts[1] << 16) | (networkParts[2] << 8) | networkParts[3];
            const ipBits = (ipParts[0] << 24) | (ipParts[1] << 16) | (ipParts[2] << 8) | ipParts[3];
            const mask = -1 << (32 - prefix);

            return (networkBits & mask) === (ipBits & mask);
        } else if (isIPv6) {
            if (prefix < 0 || prefix > 128) return false;

            /**
             * Validate IP addresses using Node.js built-in validation
             */
            if (isIP(network) !== 6 || isIP(ip) !== 6) return false;

            /**
             * Convert IPv6 addresses to binary representation
             * @param {string} addr - IPv6 address to convert
             * @returns {string} Binary representation
             */
            const ipv6ToBinary = (addr) => {
                /**
                 * Expand IPv6 address to full form
                 */
                const parts = addr.split(':');
                const expandedParts = [];
                let doubleColonIndex = parts.indexOf('');

                if (doubleColonIndex !== -1) {
                    const beforeDouble = parts.slice(0, doubleColonIndex);
                    const afterDouble = parts.slice(doubleColonIndex + 1).filter(p => p !== '');
                    const zerosNeeded = 8 - beforeDouble.length - afterDouble.length;

                    expandedParts.push(...beforeDouble);
                    for (let i = 0; i < zerosNeeded; i++) {
                        expandedParts.push('0000');
                    }
                    expandedParts.push(...afterDouble);
                } else {
                    expandedParts.push(...parts);
                }

                /**
                 * Pad each part to 4 hex digits and convert to binary
                 */
                return expandedParts
                    .map(part => parseInt(part.padStart(4, '0'), 16))
                    .map(num => num.toString(2).padStart(16, '0'))
                    .join('');
            };

            const networkBinary = ipv6ToBinary(network);
            const ipBinary = ipv6ToBinary(ip);

            if (networkBinary.length !== 128 || ipBinary.length !== 128) return false;

            /**
             * Compare up to prefix length
             */
            const networkPrefix = networkBinary.substring(0, prefix);
            const ipPrefix = ipBinary.substring(0, prefix);

            return networkPrefix === ipPrefix;
        }

        return false;
    } catch {
        return false;
    }
};

/**
 * Normalizes a host for comparison. URL.hostname wraps IPv6 addresses in
 * brackets ("[::1]"), while the configuration lists them without ("::1").
 * @param {string} host - Hostname, IP address or CIDR notation
 * @returns {string} Lowercase host without IPv6 brackets
 */
const normalizeHost = (host) => host.toLowerCase().replace(/^\[(.*)\]$/, '$1');

/**
 * Validates URL against security policies (allowed/blocked domains)
 * @param {string} url - URL to validate
 * @param {string[]} allowedDomains - List of allowed domains (empty = allow all)
 * @param {string[]} blockedDomains - List of blocked domains (supports CIDR for IPs)
 * @returns {boolean} True if URL is allowed, false otherwise
 */
export const isUrlAllowed = (url, allowedDomains, blockedDomains) => {
    try {
        const parsedUrl = new URL(url);
        const hostname = normalizeHost(parsedUrl.hostname);

        for (const blockedDomain of blockedDomains) {
            const blocked = normalizeHost(blockedDomain);

            if (blocked.includes('/')) {
                if (isIpInCidr(hostname, blocked)) {
                    return false;
                }
            } else {
                if (hostname === blocked || hostname.endsWith(`.${blocked}`)) {
                    return false;
                }
            }
        }

        if (allowedDomains.length === 0) {
            return true;
        }
        for (const allowedDomain of allowedDomains) {
            const allowed = normalizeHost(allowedDomain);
            if (hostname === allowed || hostname.endsWith(`.${allowed}`)) {
                return true;
            }
        }

        return false;
    } catch {
        return false;
    }
};
