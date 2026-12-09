// Times and ages, as people read them.
import { date, t } from './i18n.svelte';

/** ageText is the age a title is for: "All ages", "12+"; nothing when unknown. */
export function ageText(years?: number): string {
  if (typeof years !== 'number' || !Number.isFinite(years) || years < 0) return '';
  return years === 0 ? t('age.all') : t('age.from', { age: years });
}

/** duration is a length: "1 h 42 min". */
export function duration(ms: number): string {
  const minutes = Math.round(ms / 60000);
  return minutes >= 60
    ? t('time.hoursMinutes', { h: Math.floor(minutes / 60), m: minutes % 60 })
    : t('time.minutes', { m: minutes });
}

/** clock is a position: "1:02:03" or "2:03". */
export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor(s / 60) % 60;
  const ss = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return hh ? `${hh}:${two(mm)}:${two(ss)}` : `${mm}:${two(ss)}`;
}

/** trackLabel is an audio or subtitle track's name as the server gives it,
 * its language said in words where the server knows none ("?"). */
export function trackLabel(label?: string): string {
  const parts = (label ?? '').split(' · ').map((part) => part.trim());
  if (!parts.some((part) => part && part !== '?')) return t('player.unknownLanguage');
  return parts.map((part) => (part === '?' ? t('player.unknownLanguage') : part)).filter(Boolean).join(' · ');
}

/** pictureText names a paired server's picture as the player names
 * versions: "2160p · HDR10 · Dolby Vision", "SD" below 720 lines. */
export function pictureText(p?: { height: number; hdr?: string[] }): string {
  if (!p || !(p.height > 0)) return '';
  const names: Record<string, string> = { hdr10: 'HDR10', hlg: 'HLG', dv: 'Dolby Vision' };
  const hdr = (p.hdr ?? []).map((f) => names[f]).filter(Boolean);
  return [p.height < 720 ? 'SD' : `${p.height}p`, ...hdr].join(' · ');
}

/** shortList cuts names to the first few: those shown, and how many more
 * there are (0 when all are). */
export function shortList(names: string[], shown = 3): { names: string[]; more: number } {
  return names.length <= shown ? { names, more: 0 } : { names: names.slice(0, shown), more: names.length - shown };
}

/** day writes a calendar day, "2001-07-20", as that very day wherever the
 * reader is (a date alone read as UTC would be the day before west of it). */
export function day(ymd: string, style: 'medium' | 'long' = 'long'): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? date(new Date(`${ymd}T12:00:00`), style) : '';
}

/** regionName is a country's name in the site's language, from its ISO
 * 3166-1 code ("JP": "Japan"); the code itself when unknown. */
export function regionName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

/** languageIn is a language's name in the site's language, from its ISO
 * 639-1 code ("ja": "Japanese"); "" when unknown. */
export function languageIn(code: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code);
    return !name || name === code ? '' : name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    return '';
  }
}
