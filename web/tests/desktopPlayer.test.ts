import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  formatPlayerClock,
  formatRemainingClock,
  formatTrackDisplayTitle,
  formatTrackLanguage,
  isNearEpisodeEnd,
} from '../src/engine/desktopPlayerHelpers.ts';

const require = createRequire(import.meta.url);
const {
  MpvController,
  VOICE_BOOST_FILTER,
  buildMpvArgs,
  normalizeTrackList,
} = require('../../desktop/mpvController.cjs');

test('formatPlayerClock et formatRemainingClock formatent correctement les durées', () => {
  assert.equal(formatPlayerClock(0), '0:00');
  assert.equal(formatPlayerClock(65), '1:05');
  assert.equal(formatPlayerClock(3723), '1:02:03');
  assert.equal(formatPlayerClock(Number.NaN), '0:00');

  assert.equal(formatRemainingClock(10, 0), null);
  assert.equal(formatRemainingClock(100, 100), 'Terminé');
  assert.equal(formatRemainingClock(80, 100), '-<1 min');
  assert.equal(formatRemainingClock(0, 42 * 60), '-42 min');
  assert.equal(formatRemainingClock(0, 72 * 60), '-1h12');
  assert.equal(formatRemainingClock(0, 120 * 60), '-2h');
});

test('formatTrackLanguage et formatTrackDisplayTitle produisent des libellés lisibles', () => {
  assert.equal(formatTrackLanguage('fra'), 'Français');
  assert.equal(formatTrackLanguage('fr-FR'), 'Français');
  assert.equal(formatTrackLanguage('jpn'), 'Japonais');
  assert.equal(formatTrackLanguage('eng'), 'Anglais');
  assert.equal(formatTrackLanguage(''), 'Inconnu');

  const audioInfo = formatTrackDisplayTitle(
    {
      id: 1,
      type: 'audio',
      title: 'TrueHD Atmos',
      lang: 'fra',
      codec: 'eac3',
      channels: 6,
      selected: true,
      isDefault: true,
      forced: false,
      external: false,
    },
    0,
  );
  assert.equal(audioInfo.primary, 'TrueHD Atmos');
  assert.equal(audioInfo.secondary, 'Français · EAC3 · 5.1 · Défaut');

  const subInfo = formatTrackDisplayTitle(
    {
      id: 2,
      type: 'sub',
      title: null,
      lang: 'fr',
      codec: 'ass',
      channels: null,
      selected: false,
      isDefault: false,
      forced: true,
      external: true,
    },
    0,
  );
  assert.equal(subInfo.primary, 'Français');
  assert.equal(subInfo.secondary, 'ASS · Forcés · Externe');
});

test('isNearEpisodeEnd détecte la fin d’épisode et EOF', () => {
  assert.equal(isNearEpisodeEnd(0, 1500, true), true);
  assert.equal(isNearEpisodeEnd(100, 110, false), false);
  assert.equal(isNearEpisodeEnd(1440, 1500, false), true);
  assert.equal(isNearEpisodeEnd(1390, 1500, false), true);
  assert.equal(isNearEpisodeEnd(500, 1500, false), false);
});

test('buildMpvArgs configure le mode embarqué --wid avec et sans voiceBoost', () => {
  const embeddedWithVoice = buildMpvArgs(
    {
      url: 'https://example.com/movie.mkv',
      title: 'Dune',
      subtitle: '4K HDR',
      wid: '123456',
      voiceBoost: true,
      startSeconds: 120,
    },
    '\\\\.\\pipe\\test-ipc',
  );

  assert.ok(embeddedWithVoice.includes('--wid=123456'));
  assert.ok(embeddedWithVoice.includes('--keep-open=yes'));
  assert.ok(embeddedWithVoice.includes('--no-auto-window-resize'));
  assert.ok(embeddedWithVoice.includes('--osc=no'));
  assert.ok(embeddedWithVoice.includes('--osd-level=0'));
  assert.ok(embeddedWithVoice.includes('--input-default-bindings=no'));
  assert.ok(embeddedWithVoice.includes('--audio-channels=stereo'));
  assert.ok(embeddedWithVoice.includes('--audio-normalize-downmix=yes'));
  assert.ok(embeddedWithVoice.includes(`--af=${VOICE_BOOST_FILTER}`));
  assert.ok(embeddedWithVoice.includes('--start=120'));
  assert.equal(embeddedWithVoice.at(-1), 'https://example.com/movie.mkv');

  const embeddedWithoutVoice = buildMpvArgs(
    {
      url: 'https://example.com/movie.mkv',
      title: 'Dune',
      wid: '123456',
      voiceBoost: false,
      startSeconds: 2,
    },
    '\\\\.\\pipe\\test-ipc',
  );
  assert.ok(!embeddedWithoutVoice.includes('--audio-channels=stereo'));
  assert.ok(!embeddedWithoutVoice.some((a: string) => a.startsWith('--af=')));
  assert.ok(!embeddedWithoutVoice.some((a: string) => a.startsWith('--start=')));

  const standalone = buildMpvArgs(
    {
      url: 'https://example.com/movie.mkv',
      title: 'Dune',
    },
    '/tmp/test.sock',
  );
  assert.ok(!standalone.some((a: string) => a.startsWith('--wid=')));
  assert.ok(standalone.includes('--keep-open=no'));
  assert.ok(standalone.includes('--osd-level=1'));
});

test('normalizeTrackList filtre et normalise les pistes audio et sous-titres', () => {
  const { audioTracks, subtitleTracks } = normalizeTrackList([
    { id: 1, type: 'video', codec: 'hevc' },
    {
      id: 2,
      type: 'audio',
      lang: 'fra',
      title: 'VF',
      codec: 'eac3',
      'demux-channel-count': 6,
      selected: true,
      default: true,
    },
    {
      id: 3,
      type: 'sub',
      lang: 'fra',
      title: 'Français complet',
      codec: 'subrip',
      forced: false,
      external: true,
      selected: false,
    },
  ]);

  assert.equal(audioTracks.length, 1);
  assert.equal(audioTracks[0].channels, 6);
  assert.equal(audioTracks[0].selected, true);
  assert.equal(subtitleTracks.length, 1);
  assert.equal(subtitleTracks[0].external, true);
});

test('MpvController handleIpcLine et executeCommand pilotent état et commandes IPC', () => {
  const events: Array<Record<string, unknown>> = [];
  const written: Array<{ command: unknown[] }> = [];
  const controller = new MpvController('', (ev: Record<string, unknown>) => events.push(ev));
  controller.ipcSocket = {
    destroyed: false,
    write: (line: string) => {
      written.push(JSON.parse(line.trim()));
    },
  };

  controller.handleIpcLine(JSON.stringify({ event: 'property-change', name: 'duration', data: 1800 }));
  controller.handleIpcLine(JSON.stringify({ event: 'property-change', name: 'time-pos', data: 42.5 }));
  controller.handleIpcLine(JSON.stringify({ event: 'property-change', name: 'pause', data: true }));
  controller.handleIpcLine(JSON.stringify({ event: 'property-change', name: 'paused-for-cache', data: false }));
  controller.handleIpcLine(JSON.stringify({ event: 'property-change', name: 'volume', data: 85 }));
  controller.handleIpcLine(JSON.stringify({ event: 'property-change', name: 'eof-reached', data: true }));
  controller.handleIpcLine(
    JSON.stringify({
      event: 'property-change',
      name: 'track-list',
      data: [{ id: 1, type: 'audio', lang: 'fra', selected: true }],
    }),
  );
  controller.handleIpcLine(JSON.stringify({ event: 'end-file', reason: 'error', file_error: 'network' }));

  assert.equal(controller.durationSec, 1800);
  assert.equal(controller.positionSec, 42.5);
  assert.equal(controller.paused, true);
  assert.equal(controller.volume, 85);
  assert.equal(controller.eofReached, true);
  assert.equal(controller.audioTracks.length, 1);
  assert.ok(events.some((e) => e.type === 'tracks'));
  assert.ok(events.some((e) => e.type === 'error' && String(e.message).includes('network')));

  assert.equal(controller.executeCommand({ type: 'set-voice-boost', enabled: false }).ok, true);
  assert.equal(controller.voiceBoostEnabled, false);
  assert.deepEqual(written.slice(-2).map((w) => w.command), [
    ['af', 'clr', ''],
    ['set_property', 'audio-channels', 'auto-safe'],
  ]);

  assert.equal(controller.executeCommand({ type: 'set-voice-boost', enabled: true }).ok, true);
  assert.equal(controller.voiceBoostEnabled, true);
  assert.deepEqual(written.slice(-3).map((w) => w.command), [
    ['set_property', 'audio-channels', 'stereo'],
    ['set_property', 'audio-normalize-downmix', true],
    ['af', 'set', VOICE_BOOST_FILTER],
  ]);

  controller.executeCommand({ type: 'set-audio-track', id: 2 });
  controller.executeCommand({ type: 'set-subtitle-track', id: 'no' });
  controller.executeCommand({ type: 'seek', seconds: 10, mode: 'relative' });
  controller.executeCommand({ type: 'set-volume', volume: 999 });
  controller.executeCommand({ type: 'set-speed', speed: 3.5 });

  assert.deepEqual(written.slice(-5).map((w) => w.command), [
    ['set_property', 'aid', 2],
    ['set_property', 'sid', 'no'],
    ['seek', 10, 'relative'],
    ['set_property', 'volume', 150],
    ['set_property', 'speed', 2],
  ]);
});
