import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { CsvReportBuilder } from '../utils/csv-report.mjs';
import { getFailureMessages } from '../utils/failure-messages.mjs';
import {
    generateBaseFilename,
    isValidFilename,
    sanitizeFilenamePart
} from '../utils/filename.mjs';
import { renderTemplate } from '../utils/template.mjs';
import { isUrlAllowed } from '../utils/url-policy.mjs';

test('filename utilities produce safe filenames', () => {
    assert.equal(sanitizeFilenamePart('../CON/test?.html'), '_CON_test_.html');

    const filename = generateBaseFilename('https://example.com/a/path?q=hello%20world');
    assert.equal(filename, 'example.com_a_path_q_hello_20world');
    assert.equal(isValidFilename(filename), true);
    assert.equal(isValidFilename('../unsafe'), false);
});

test('long URLs sharing the same beginning get distinct filenames', () => {
    const longPath = encodeURIComponent('アクセシビリティ方針について');
    const longQuery = 'q='.padEnd(150, 'x');
    const longHost = [60, 60].map(length => 'h'.repeat(length)).join('.');
    const pairs = [
        [`https://example.com/${longPath}/a`, `https://example.com/${longPath}/b`],
        [`https://example.com/?${longQuery}a`, `https://example.com/?${longQuery}b`],
        [`https://${longHost}.example.com/`, `https://${longHost}.example.org/`],
        [`https://example.com/${longPath}/?${longQuery}a`, `https://example.com/${longPath}/?${longQuery}b`]
    ];

    for (const [first, second] of pairs) {
        const filename = generateBaseFilename(first);
        assert.notEqual(filename, generateBaseFilename(second));
        assert.equal(filename, generateBaseFilename(first));
        assert.equal(isValidFilename(`${filename}.html`), true);
    }
});

test('raw and browser-normalized forms of a long URL share a filename', () => {
    const rawUrl = 'https://EXAMPLE.com/アクセシビリティ方針について/a';
    assert.equal(generateBaseFilename(rawUrl), generateBaseFilename(new URL(rawUrl).href));
});

test('template values are inserted literally', () => {
    const content = "$& $` $' $$ $1 $&#039; {{URL}}";
    assert.equal(
        renderTemplate('<p>{{URL}}</p>{{CONTENT}}{{UNKNOWN}}', { URL: 'https://example.com/', CONTENT: content }),
        `<p>https://example.com/</p>${content}{{UNKNOWN}}`
    );
});

test('failure messages include any, none and all checks', () => {
    assert.deepEqual(getFailureMessages({
        any: [{ message: 'any' }],
        none: [{ message: 'none' }],
        all: [{ message: 'all' }, { message: '' }]
    }), ['any', 'none', 'all']);
    assert.deepEqual(getFailureMessages({ all: [{ message: 'only all' }] }), ['only all']);
    assert.deepEqual(getFailureMessages(undefined), []);
});

test('blocked hosts cover IPv6, CIDR ranges and subdomains', () => {
    const blocked = ['localhost', '::1', '10.0.0.0/8', 'fd00::/8', 'example.net'];
    const cases = [
        ['http://[::1]/', false],
        ['http://[::1]:8080/path', false],
        ['http://[0:0:0:0:0:0:0:1]/', false],
        ['http://[fd12::1]/', false],
        ['http://[2001:db8::1]/', true],
        ['http://localhost/', false],
        ['http://10.1.2.3/', false],
        ['http://11.1.2.3/', true],
        ['https://sub.example.net/', false],
        ['https://example.com/', true]
    ];
    for (const [url, expected] of cases) {
        assert.equal(isUrlAllowed(url, [], blocked), expected, url);
    }
    assert.equal(isUrlAllowed('http://[::1]/', [], ['[::1]']), false);
    assert.equal(isUrlAllowed('http://[2001:db8::1]/', ['2001:db8::1'], blocked), true);
    assert.equal(isUrlAllowed('https://example.com/', ['example.org'], blocked), false);
});

test('CSV reports escape fields and neutralize spreadsheet formulas', async () => {
    const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'axe-auto-reporter-'));
    const filePath = path.join(temporaryDirectory, 'report.csv');

    try {
        const report = new CsvReportBuilder({ filePath });
        await report.addViolations({
            url: '=HYPERLINK("https://example.com")',
            violations: [{
                description: 'Contains, comma',
                helpUrl: 'https://example.com/help',
                tags: ['wcag2a'],
                nodes: [{
                    impact: 'serious',
                    any: [{ message: '+SUM(1,1)' }],
                    none: [],
                    all: [],
                    failureSummary: 'Fix "quoted" value',
                    html: '<div>example</div>',
                    target: ['#example']
                }]
            }]
        });
        await report.close();

        const csv = await readFile(filePath, 'utf8');
        assert.match(csv, /^\uFEFFurl,チェック内容,/);
        assert.equal(csv.lastIndexOf('\uFEFF'), 0);
        assert.match(csv, /'\=HYPERLINK\(""https:\/\/example\.com""\)/);
        assert.match(csv, /'\+SUM\(1,1\)/);
        assert.match(csv, /"Contains, comma"/);
        assert.match(csv, /"Fix ""quoted"" value"/);
    } finally {
        await rm(temporaryDirectory, { recursive: true, force: true });
    }
});
