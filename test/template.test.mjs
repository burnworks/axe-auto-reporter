import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('report script does not fail when no filter is rendered', async () => {
    const template = await readFile(new URL('../template/template.html', import.meta.url), 'utf8');
    const script = template.match(/<script>([\s\S]*?)<\/script>/)[1];

    let onReady;
    vm.runInNewContext(script, {
        document: {
            addEventListener: (type, handler) => { onReady = handler; },
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => []
        }
    });

    assert.equal(typeof onReady, 'function');
    assert.doesNotThrow(onReady);
});
