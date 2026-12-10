// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// 将 Folia 的歌词、播放时钟和音频频段传给来自 woshi32s/liziair 的形态。

const MODES = [
    { id: '001-particles', zh: '粒子歌词', en: 'Particle Lyrics', order: 477 },
    { id: '002-starfield', zh: '星际歌词', en: 'Starfield', order: 476 },
    { id: '010-embers', zh: '余烬', en: 'Embers', order: 475 },
    { id: '031-cube', zh: 'CSS 立方体', en: 'CSS Cube', order: 474 },
    { id: '067-etch', zh: '电蚀刻痕', en: 'Arc Etch', order: 472 },
    { id: '083-frost', zh: '霜花结晶', en: 'Frost', order: 473 },
    { id: '099-bioluma', zh: '生物荧光', en: 'Bioluminescence', order: 478 },
    { id: '510-blockwall', zh: '积木字墙', en: 'Block Wall', order: 479 },
    { id: '542-thunderhead', zh: '雷暴云砧', en: 'Thunderhead', order: 481 },
    { id: '552-rainpavilion', zh: '烟雨江南', en: 'Rain Pavilion', order: 480 },
    { id: '559-highway', zh: '落日公路', en: 'Sunset Highway', order: 471, ownBackground: true },
    { id: '561-popart', zh: '波普网点', en: 'Halftone Pop', order: 482 },
    { id: '563-arcade', zh: '体素街机', en: 'Voxel Arcade', order: 470, ownBackground: true },
    { id: '582-tunnel', zh: '隧道远光', en: 'Tunnel Headlight', order: 483 },
    { id: '604-noir', zh: '黑色电影', en: 'Noir Blinds', order: 484 },
    { id: '614-portal', zh: '非欧传送门', en: 'Portal Rooms', order: 485 },
    { id: '617-underwater', zh: '水底教室', en: 'Underwater Classroom', order: 486 },
    { id: '621-overpass', zh: '末日高架', en: 'Apocalyptic Overpass', order: 487 },
    { id: '628-paperflash', zh: '纸页快闪', en: 'Paper Flash', order: 488, wordTiming: true },
    { id: '629-motionpath', zh: '运动路径', en: 'Motion Path', order: 489 },
    { id: '631-startrack', zh: '星轨跟拍', en: 'Stellar Tracking', order: 490 },
];

const DEFAULTS = {
    opacity: 1,
    accentColor: '#96a5ff',
};

const SETTINGS = [
    {
        key: 'opacity', type: 'number', min: 0.2, max: 1, step: 0.01, defaultValue: DEFAULTS.opacity,
        label: { 'zh-CN': '不透明度', en: 'Opacity' }, group: { 'zh-CN': '外观', en: 'Appearance' },
    },
    {
        key: 'accentColor', type: 'color', defaultValue: DEFAULTS.accentColor,
        label: { 'zh-CN': '强调色', en: 'Accent color' }, group: { 'zh-CN': '外观', en: 'Appearance' },
    },
];

// Folia 在入口 URL 上带内容摘要，子模块沿用该摘要，以便重载新版形态。
const stageVersion = new URL(import.meta.url).search;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const hexToRgb = (hex) => {
    const value = /^#[0-9a-f]{6}$/i.test(String(hex)) ? String(hex) : DEFAULTS.accentColor;
    return [1, 3, 5].map((start) => parseInt(value.slice(start, start + 2), 16));
};

// 纸页快闪以逐词时间定位中心词，形态协议需要把时间展开到字符。
const timedCharacters = (words, text, lineStart) => {
    if (!Array.isArray(words) || words.length === 0 || !text) return null;
    const times = new Array(text.length).fill(null);
    let cursor = 0;
    for (const word of words) {
        const wordText = typeof word.text === 'string' ? word.text : '';
        if (!wordText) continue;
        let at = text.indexOf(wordText, cursor);
        if (at < 0) at = text.indexOf(wordText);
        if (at < 0) continue;
        const start = Number.isFinite(word.startTime) ? word.startTime : lineStart;
        const end = Number.isFinite(word.endTime) ? word.endTime : start + 0.2;
        const span = Math.max(0.001, end - start);
        for (let index = 0; index < wordText.length; index += 1) {
            times[at + index] = { t: start + (span * index) / wordText.length };
        }
        cursor = at + wordText.length;
    }
    return times.some((value) => value !== null) ? times : null;
};

const mountStage = (container, ctx, mode, html) => {
    const readSettings = () => ({ ...DEFAULTS, ...ctx.getSettings() });
    let settings = readSettings();

    const root = document.createElement('div');
    root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('allow', 'autoplay');
    frame.setAttribute('scrolling', 'no');
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:transparent;';
    if (!mode.ownBackground) {
        root.style.isolation = 'auto';
        frame.style.mixBlendMode = 'screen';
        html = html.replace('</head>', '<style>html,body{background:transparent!important}</style></head>');
    }

    const lines = ctx.lines.map((line) => {
        const start = Number.isFinite(line.startTime) ? line.startTime : 0;
        const end = Number.isFinite(line.endTime) ? line.endTime : start + 3;
        const text = line.fullText || '';
        return {
            t: start,
            dur: Math.max(0.4, end - start),
            text,
            chars: mode.wordTiming ? timedCharacters(line.words, text, start) : null,
        };
    });

    const send = (type, payload) => {
        frame.contentWindow?.postMessage({ __c100: 1, type, payload }, '*');
    };
    const init = () => {
        const song = ctx.song || {};
        const lastLine = lines.at(-1);
        const duration = ctx.getDuration() || (lastLine ? lastLine.t + lastLine.dur + 4 : 40);
        send('init', {
            song: {
                id: 'folia',
                name: song.title || 'Folia',
                artists: song.artist || '',
                album: song.album || '',
                cover: '',
            },
            accent: hexToRgb(settings.accentColor),
            duration: Math.max(1, duration),
            lines,
        });
    };
    const updateOpacity = () => {
        const opacity = Number.isFinite(settings.opacity) ? settings.opacity : DEFAULTS.opacity;
        frame.style.opacity = String(clamp(opacity, 0.2, 1));
    };

    let started = false;
    let loadTimer;
    let lastLive = 0;
    let bassAverage = 0.2;
    let lastBeatAt = 0;
    let beatIndex = 0;
    const start = () => {
        if (started) return;
        started = true;
        clearTimeout(loadTimer);
        clearTimeout(fallbackTimer);
        init();
    };
    const onLoad = () => {
        if (!started) loadTimer = setTimeout(start, 60);
    };
    const onMessage = ({ source, data }) => {
        if (source === frame.contentWindow && data?.__c100 === 1 && data.type === 'ready') start();
    };

    const fallbackTimer = setTimeout(start, 700);
    frame.addEventListener('load', onLoad, { once: true });
    window.addEventListener('message', onMessage);
    updateOpacity();
    frame.srcdoc = html;
    root.appendChild(frame);
    container.appendChild(root);

    ctx.onFrame((timestamp) => {
        const showText = ctx.getDisplay().showText !== false;
        frame.style.visibility = showText ? 'visible' : 'hidden';
        if (!started || !showText) return;

        const playing = !ctx.isPaused();
        send('tick', { time: ctx.lyricTime.get(), playing });

        const { bass, lowMid, mid, vocal, treble } = ctx.audio.getBands();
        if (timestamp - lastLive > 80) {
            lastLive = timestamp;
            send('live', {
                bpm: 120,
                playing,
                level: clamp((bass + lowMid + mid + vocal + treble) / 5, 0, 1),
                bass: clamp(bass, 0, 1),
                mid: clamp(mid, 0, 1),
                treble: clamp(treble, 0, 1),
            });
        }

        bassAverage = bassAverage * 0.94 + bass * 0.06;
        if (bass > Math.max(0.18, bassAverage * 1.22) && timestamp - lastBeatAt > 140) {
            lastBeatAt = timestamp;
            beatIndex += 1;
            send('beat', { index: beatIndex, level: clamp(bass, 0, 1) });
        }
    });

    ctx.onChange(() => {
        const next = readSettings();
        const accentChanged = next.accentColor !== settings.accentColor;
        settings = next;
        updateOpacity();
        if (started && accentChanged) init();
    });

    return () => {
        clearTimeout(loadTimer);
        clearTimeout(fallbackTimer);
        frame.removeEventListener('load', onLoad);
        window.removeEventListener('message', onMessage);
        root.remove();
    };
};

export default function activate(folium) {
    for (const mode of MODES) {
        folium.registries.visualizers.register({
            id: mode.id,
            label: { 'zh-CN': mode.zh, en: mode.en },
            order: mode.order,
            hostLayers: { background: !mode.ownBackground, subtitles: true },
            settings: SETTINGS,
            async mount(container, ctx) {
                let disposed = false;
                ctx.onDispose(() => { disposed = true; });
                const { default: html } = await import(`./stages/${mode.id}.mjs${stageVersion}`);
                if (!disposed) return mountStage(container, ctx, mode, html);
            },
        });
    }
}
