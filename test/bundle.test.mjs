import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import activate from '../lizi-mods/client.mjs';

class Element extends EventTarget {
    children = [];
    style = {};
    attributes = new Map();
    messages = [];
    contentWindow = { postMessage: (message) => this.messages.push(message) };

    setAttribute(name, value) {
        this.attributes.set(name, value);
    }

    appendChild(child) {
        child.parent = this;
        this.children.push(child);
    }

    remove() {
        this.parent.children.splice(this.parent.children.indexOf(this), 1);
    }
}

const registerModes = (t) => {
    globalThis.document = { createElement: () => new Element() };
    globalThis.window = new EventTarget();
    t.after(() => {
        delete globalThis.document;
        delete globalThis.window;
    });
    const modes = [];
    activate({ registries: { visualizers: { register: (mode) => modes.push(mode) } } });
    return modes;
};

const setupMount = () => {
    const container = new Element();
    const state = { settings: {}, showText: true };
    const context = {
        lines: [{
            fullText: '花 开了',
            startTime: 1,
            endTime: 3,
            words: [{ text: '花', startTime: 1, endTime: 2 }, { text: '开了', startTime: 2, endTime: 3 }],
        }],
        song: { title: '本地测试', artist: 'Folia' },
        lyricTime: { get: () => 2.5 },
        audio: { getBands: () => ({ bass: 0.9, lowMid: 0.3, mid: 0.2, vocal: 0.1, treble: 0.5 }) },
        getDuration: () => 12,
        getDisplay: () => ({ showText: state.showText }),
        getSettings: () => state.settings,
        isPaused: () => false,
        onChange: (listener) => { state.change = listener; },
        onFrame: (listener) => { state.frame = listener; },
        onDispose: (listener) => { state.dispose = listener; },
    };
    return { container, state, context };
};

const ready = (source) => {
    const event = Object.assign(new Event('message'), { source, data: { __c100: 1, type: 'ready' } });
    window.dispatchEvent(event);
};

test('the bundle registers and mounts all 21 packaged stages', async (t) => {
    const modes = registerModes(t);
    const stageIds = readdirSync(new URL('../lizi-mods/stages/', import.meta.url))
        .map((file) => file.slice(0, -'.mjs'.length));
    assert.equal(modes.length, 21);
    assert.deepEqual(modes.map(({ id }) => id).sort(), stageIds.sort());
    for (const mode of modes) {
        const { container, context } = setupMount();
        const usesHostBackground = !['559-highway', '563-arcade'].includes(mode.id);
        assert.deepEqual(mode.hostLayers, { background: usesHostBackground, subtitles: true }, mode.id);
        assert.deepEqual(mode.settings.map(({ key }) => key), ['opacity', 'accentColor']);
        const dispose = await mode.mount(container, context);
        try {
            const frame = container.children[0].children[0];
            assert.equal(frame.attributes.get('sandbox'), 'allow-scripts');
            assert.match(frame.srcdoc, /<html[\s>]/i, mode.id);
            assert.equal(frame.style.mixBlendMode, usesHostBackground ? 'screen' : undefined, mode.id);
        } finally {
            dispose();
        }
        assert.equal(container.children.length, 0);
    }
});

test('paper flash uses word timing and supports simultaneous opacity and accent changes', async (t) => {
    const mode = registerModes(t).find(({ id }) => id === '628-paperflash');
    const { container, context, state } = setupMount();
    const dispose = await mode.mount(container, context);
    const frame = container.children[0].children[0];
    ready({});
    assert.equal(frame.messages.length, 0);
    ready(frame.contentWindow);
    assert.deepEqual(frame.messages[0].payload.lines[0].chars, [{ t: 1 }, null, { t: 2 }, { t: 2.5 }]);
    state.settings = { opacity: 0.4, accentColor: '#fedcba' };
    state.change();
    assert.equal(frame.style.opacity, '0.4');
    assert.deepEqual(frame.messages[1].payload.accent, [254, 220, 186]);
    assert.equal(frame.messages[1].type, 'init');
    state.frame(200);
    assert.deepEqual(frame.messages.slice(2).map(({ type }) => type), ['tick', 'live', 'beat']);
    assert.deepEqual(frame.messages[2].payload, { time: 2.5, playing: true });
    state.showText = false;
    state.frame(400);
    assert.equal(frame.style.visibility, 'hidden');
    assert.equal(frame.messages.length, 5);
    dispose();
    ready(frame.contentWindow);
    assert.equal(frame.messages.length, 5);
    assert.equal(container.children.length, 0);
});

test('a stage finishing its import after disposal never mounts an iframe', async (t) => {
    const [mode] = registerModes(t);
    const { container, context, state } = setupMount();
    const mounting = mode.mount(container, context);
    state.dispose();
    assert.equal(await mounting, undefined);
    assert.equal(container.children.length, 0);
});
