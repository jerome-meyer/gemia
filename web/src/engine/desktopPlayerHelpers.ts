import type { DesktopMediaTrack } from './desktopBridge.ts';

const LANGUAGE_LABELS: Record<string, string> = {
  fr: 'Français',
  fre: 'Français',
  fra: 'Français',
  en: 'Anglais',
  eng: 'Anglais',
  ja: 'Japonais',
  jpn: 'Japonais',
  es: 'Espagnol',
  spa: 'Espagnol',
  de: 'Allemand',
  ger: 'Allemand',
  deu: 'Allemand',
  it: 'Italien',
  ita: 'Italien',
  pt: 'Portugais',
  por: 'Portugais',
  ko: 'Coréen',
  kor: 'Coréen',
  zh: 'Chinois',
  chi: 'Chinois',
  zho: 'Chinois',
  ru: 'Russe',
  rus: 'Russe',
  ar: 'Arabe',
  ara: 'Arabe',
  nl: 'Néerlandais',
  dut: 'Néerlandais',
  nld: 'Néerlandais',
  pl: 'Polonais',
  pol: 'Polonais',
  tr: 'Turc',
  tur: 'Turc',
  und: 'Indéterminé',
};

export function formatPlayerClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatRemainingClock(positionSec: number, durationSec: number): string | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const remainingSec = Math.max(0, Math.round(durationSec - Math.max(0, positionSec)));
  if (remainingSec === 0) return 'Terminé';
  if (remainingSec < 60) return '-<1 min';
  const totalMin = Math.round(remainingSec / 60);
  if (totalMin < 60) return `-${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `-${h}h${String(m).padStart(2, '0')}` : `-${h}h`;
}

export function formatTrackLanguage(lang?: string | null): string {
  if (!lang || !lang.trim()) return 'Inconnu';
  const key = lang.trim().toLowerCase();
  if (LANGUAGE_LABELS[key]) return LANGUAGE_LABELS[key];
  const short = key.split(/[-_]/)[0];
  if (LANGUAGE_LABELS[short]) return LANGUAGE_LABELS[short];
  return lang.trim().toUpperCase();
}

export function formatTrackDisplayTitle(
  track: DesktopMediaTrack,
  index: number,
): { primary: string; secondary: string } {
  const langLabel = track.lang ? formatTrackLanguage(track.lang) : null;
  const baseLabel = track.type === 'audio' ? `Piste audio ${index + 1}` : `Sous-titres ${index + 1}`;
  const primary = track.title || langLabel || baseLabel;

  const meta: string[] = [];
  if (langLabel && track.title && !track.title.toLowerCase().includes(langLabel.toLowerCase())) {
    meta.push(langLabel);
  }
  if (track.codec) {
    meta.push(track.codec.toUpperCase());
  }
  if (track.type === 'audio' && track.channels) {
    meta.push(track.channels === 6 ? '5.1' : track.channels === 8 ? '7.1' : `${track.channels}.0`);
  }
  if (track.forced) {
    meta.push('Forcés');
  }
  if (track.external) {
    meta.push('Externe');
  }
  if (track.isDefault) {
    meta.push('Défaut');
  }

  return {
    primary,
    secondary: meta.join(' · '),
  };
}

export function isNearEpisodeEnd(
  positionSec: number,
  durationSec: number,
  eofReached: boolean,
): boolean {
  if (eofReached) return true;
  if (!Number.isFinite(durationSec) || durationSec <= 120) return false;
  const safePos = Math.max(0, Number.isFinite(positionSec) ? positionSec : 0);
  const remaining = durationSec - safePos;
  return remaining <= 65 || safePos / durationSec >= 0.92;
}
