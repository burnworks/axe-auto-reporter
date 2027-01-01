import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const scriptPath = fileURLToPath(new URL('../build-summary.mjs', import.meta.url));

test('summary links point to the saved report after a redirect', async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), 'axe-auto-reporter-'));

    try {
        const jsonDirectory = path.join(workspace, 'run', 'json');
        await mkdir(jsonDirectory, { recursive: true });
        // Saved under the listed URL, while axe-core reports the final URL
        await writeFile(
            path.join(jsonDirectory, 'example.com_old.json'),
            JSON.stringify({ url: 'https://example.com/new', violations: [] })
        );

        await promisify(execFile)(process.execPath, [scriptPath, '--path', './run'], { cwd: workspace });

        const html = await readFile(path.join(workspace, 'run', 'summary', 'index.html'), 'utf8');
        assert.match(html, /href="\.\.\/html\/example\.com_old\.html"/);
        assert.doesNotMatch(html, /example\.com_new\.html/);
    } finally {
        await rm(workspace, { recursive: true, force: true });
    }
});
