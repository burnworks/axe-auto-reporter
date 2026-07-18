import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { CsvReportBuilder } from '../utils/csv-report.mjs';
import {
    generateBaseFilename,
    isValidFilename,
    sanitizeFilenamePart
} from '../utils/filename.mjs';

test('filename utilities produce safe filenames', () => {
    assert.equal(sanitizeFilenamePart('../CON/test?.html'), '_CON_test_.html');

    const filename = generateBaseFilename('https://example.com/a/path?q=hello%20world');
    assert.equal(filename, 'example.com_a_path_q_hello_20world');
    assert.equal(isValidFilename(filename), true);
    assert.equal(isValidFilename('../unsafe'), false);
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
        assert.match(csv, /^url,チェック内容,/);
        assert.match(csv, /'\=HYPERLINK\(""https:\/\/example\.com""\)/);
        assert.match(csv, /'\+SUM\(1,1\)/);
        assert.match(csv, /"Contains, comma"/);
        assert.match(csv, /"Fix ""quoted"" value"/);
    } finally {
        await rm(temporaryDirectory, { recursive: true, force: true });
    }
});
