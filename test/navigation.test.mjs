import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import puppeteer from 'puppeteer';

import { getHttpErrorStatus, installNavigationGuard } from '../utils/navigation.mjs';
import { isUrlAllowed } from '../utils/url-policy.mjs';

const chromePath = await puppeteer.executablePath();
const skip = existsSync(chromePath) ? false : 'Chrome for Puppeteer is not installed';

test('only HTTP statuses of 400 or above are reported as errors', () => {
    const responseWith = (status) => ({ status: () => status });
    assert.equal(getHttpErrorStatus(responseWith(200)), null);
    assert.equal(getHttpErrorStatus(responseWith(304)), null);
    assert.equal(getHttpErrorStatus(responseWith(400)), 400);
    assert.equal(getHttpErrorStatus(responseWith(503)), 503);
    assert.equal(getHttpErrorStatus(null), null);
});

test('navigation guard', { skip }, async (t) => {
    // "localhost" plays the blocked host and 127.0.0.1 the permitted one
    const blockedRequests = [];
    const server = createServer((request, response) => {
        const { port } = server.address();
        const blockedUrl = `http://localhost:${port}/secret`;

        if (request.headers.host.startsWith('localhost')) {
            blockedRequests.push(request.url);
            response.end('secret');
            return;
        }

        const routes = {
            '/redirect': () => response.writeHead(302, { location: blockedUrl }).end(),
            '/chain': () => response.writeHead(302, { location: '/redirect' }).end(),
            '/script': () => response.writeHead(200, { 'content-type': 'text/html' })
                .end(`<script>location.href = '${blockedUrl}';</script>`),
            '/allowed': () => response.writeHead(302, { location: '/page' }).end(),
            '/missing': () => response.writeHead(404).end('missing')
        };
        (routes[request.url] ?? (() => response.end('page')))();
    });
    server.listen(0);
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const browser = await puppeteer.launch();

    const visit = async (path) => {
        const page = await browser.newPage();
        const guard = await installNavigationGuard(page, url => isUrlAllowed(url, [], ['localhost']));
        const response = await page.goto(origin + path).catch(() => null);
        return { page, guard, response };
    };

    try {
        for (const path of ['/redirect', '/chain']) {
            await t.test(`blocks ${path} before connecting`, async () => {
                const { guard } = await visit(path);
                assert.throws(guard.assertNotBlocked, /blocked by security policy: http:\/\/localhost/);
                assert.deepEqual(blockedRequests, []);
            });
        }

        await t.test('blocks navigation started by a script', async () => {
            const { page, guard } = await visit('/script');
            await page.waitForNetworkIdle({ idleTime: 200 });
            assert.throws(guard.assertNotBlocked, /blocked by security policy/);
            assert.deepEqual(blockedRequests, []);
        });

        await t.test('follows permitted redirects', async () => {
            const { page, guard, response } = await visit('/allowed');
            assert.doesNotThrow(guard.assertNotBlocked);
            assert.equal(page.url(), `${origin}/page`);
            assert.equal(getHttpErrorStatus(response), null);
        });

        await t.test('exposes the status of error pages', async () => {
            const { guard, response } = await visit('/missing');
            assert.doesNotThrow(guard.assertNotBlocked);
            assert.equal(getHttpErrorStatus(response), 404);
        });
    } finally {
        await browser.close();
        server.closeAllConnections();
        server.close();
    }
});
