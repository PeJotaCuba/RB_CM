import type { FrequencyType } from '../../../core/types';
import { FREQUENCY_PRESETS } from './scheduleUtils';

export interface ParsedTextProgram {
  id: string;
  lineNumber: number;
  name: string;
  rawFrequency: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  isSpecial: boolean;
  recognized: boolean;
  warning?: string;
}

export interface TextCatalogParseResult {
  items: ParsedTextProgram[];
  ignoredLines: number;
}

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeText(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanProgramNameLine(raw: string): string {
  let line = raw.trim().replace(/\s+/g, ' ');
  line = line.replace(/^(?:programa|nombre(?:\s+del\s+programa)?|espacio)\s*:\s*/i, '');
  line = line.replace(/^[•▪▫◦‣⁃\-–—]+\s+/, '');
  return line.trim();
}

function cleanFrequencyPrefix(raw: string): string {
  let clean = raw.trim().replace(/\s+/g, ' ');
  clean = clean.replace(/^(?:frecuencia|frec\.?|emisi[oó]n|d[ií]as(?:\s+de\s+emisi[oó]n)?)\s*:\s*/i, '');
  return clean.trim();
}

const DAY_TOKEN_MAP: Record<string, number> = {
  d: 0,
  dom: 0,
  domingo: 0,
  domingos: 0,
  l: 1,
  lun: 1,
  lunes: 1,
  m: 2,
  mar: 2,
  martes: 2,
  x: 3,
  mi: 3,
  mie: 3,
  mier: 3,
  miercoles: 3,
  j: 4,
  jue: 4,
  jueves: 4,
  v: 5,
  vie: 5,
  vier: 5,
  viernes: 5,
  s: 6,
  sab: 6,
  sabado: 6,
  sabados: 6,
};

function expandDayRange(startDay: number, endDay: number): number[] {
  const result: number[] = [];
  let current = startDay;
  for (let i = 0; i < 7; i += 1) {
    result.push(current);
    if (current === endDay) break;
    current = (current + 1) % 7;
  }
  return result;
}

function matchPresetByDays(days: number[]): FrequencyType | null {
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
  for (const preset of FREQUENCY_PRESETS) {
    if (preset.type === 'CUSTOM' || preset.type === 'ESP') continue;
    const presetSorted = [...preset.days].sort((a, b) => a - b);
    if (
      presetSorted.length === sorted.length &&
      presetSorted.every((val, idx) => val === sorted[idx])
    ) {
      return preset.type;
    }
  }
  return null;
}

export function parseFrequencyLine(rawInput: string): {
  recognized: boolean;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  isSpecial: boolean;
} {
  const stripped = cleanFrequencyPrefix(rawInput);
  const norm = normalizeText(stripped)
    .replace(/[()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!norm) {
    return { recognized: false, frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false };
  }

  // Strip common Spanish filler phrases at start
  const compact = norm
    .replace(/^(?:de\s+|los\s+|las\s+|solo\s+|unicamente\s+|cada\s+)/g, '')
    .trim();

  // Direct special / eventual checks
  if (
    compact === '*' ||
    compact === 'esp' ||
    compact === 'esp.' ||
    /^(?:especial(?:es)?|eventual(?:es)?|ocasional(?:es)?|variable|sin\s+dias\s+fijos|fuera\s+de\s+programacion)$/.test(
      compact
    )
  ) {
    return { recognized: true, frequencyType: 'ESP', daysOfWeek: [], isSpecial: true };
  }

  // Daily / all days
  if (
    /^(?:l\s*-\s*d|ld|todos\s+los\s+dias|diario|diaria|diariamente|toda\s+la\s+semana|lunes\s*(?:a|-|al)\s*domingos?)$/.test(
      compact
    )
  ) {
    return {
      recognized: true,
      frequencyType: 'L-D',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      isSpecial: false,
    };
  }

  // Weekend shortcut
  if (/^(?:fin\s+de\s+semana|fines\s+de\s+semana)$/.test(compact)) {
    return { recognized: true, frequencyType: 'CUSTOM', daysOfWeek: [6, 0], isSpecial: false };
  }

  // Exact range like "L-V", "Lunes a Viernes", "Lun - Sáb", "Domingo a Viernes"
  const rangeMatch = compact.match(/^([a-z]+)\s*(?:a|al|-|–|—|hasta)\s*([a-z]+)$/);
  if (rangeMatch) {
    const startDay = DAY_TOKEN_MAP[rangeMatch[1]];
    const endDay = DAY_TOKEN_MAP[rangeMatch[2]];
    if (startDay !== undefined && endDay !== undefined) {
      const days = expandDayRange(startDay, endDay);
      const matchedPreset = matchPresetByDays(days);
      return {
        recognized: true,
        frequencyType: matchedPreset || 'CUSTOM',
        daysOfWeek: days,
        isSpecial: false,
      };
    }
  }

  // Compact 2-letter codes like "LV", "LS", "DV", "LD"
  if (compact === 'lv') {
    return { recognized: true, frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false };
  }
  if (compact === 'ls') {
    return { recognized: true, frequencyType: 'L-S', daysOfWeek: [1, 2, 3, 4, 5, 6], isSpecial: false };
  }
  if (compact === 'dv') {
    return { recognized: true, frequencyType: 'D-V', daysOfWeek: [0, 1, 2, 3, 4, 5], isSpecial: false };
  }

  // List of days (e.g. "Sábado", "Domingos", "Martes y Jueves", "Lunes, Miércoles y Viernes", "L M V")
  const tokens = compact
    .replace(/\b(?:solo|unicamente|los|las|dias|dia)\b/g, ' ')
    .split(/[\s,;/+]+|\by\b|\be\b/g)
    .map((t) => t.replace(/\.+$/, '').trim())
    .filter(Boolean);

  if (tokens.length > 0 && tokens.every((t) => DAY_TOKEN_MAP[t] !== undefined)) {
    const days = Array.from(new Set(tokens.map((t) => DAY_TOKEN_MAP[t])));
    const matchedPreset = matchPresetByDays(days);
    return {
      recognized: true,
      frequencyType: matchedPreset || 'CUSTOM',
      daysOfWeek: days,
      isSpecial: false,
    };
  }

  // Fallback substring heuristics for sentences like "Se emite de lunes a viernes por la tarde"
  if (/lunes\s*(?:a|-|al)\s*viernes/.test(norm)) {
    return { recognized: true, frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false };
  }
  if (/lunes\s*(?:a|-|al)\s*sabados?/.test(norm)) {
    return { recognized: true, frequencyType: 'L-S', daysOfWeek: [1, 2, 3, 4, 5, 6], isSpecial: false };
  }
  if (/domingo\s*(?:a|-|al)\s*viernes/.test(norm)) {
    return { recognized: true, frequencyType: 'D-V', daysOfWeek: [0, 1, 2, 3, 4, 5], isSpecial: false };
  }
  if (/lunes\s*(?:a|-|al)\s*domingos?/.test(norm) || /todos\s+los\s+dias/.test(norm)) {
    return {
      recognized: true,
      frequencyType: 'L-D',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      isSpecial: false,
    };
  }

  return { recognized: false, frequencyType: 'L-V', daysOfWeek: [1, 2, 3, 4, 5], isSpecial: false };
}

function isDecorativeLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^[-_=*~·•]{3,}$/.test(t)) return true;
  return false;
}

function tryInlineSplit(line: string): { name: string; rawFreq: string } | null {
  // Tab or pipe separated on a single line (only used if not followed by a frequency line)
  if (line.includes('\t')) {
    const parts = line
      .split('\t')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const candidateFreq = parts[parts.length - 1];
      if (parseFrequencyLine(candidateFreq).recognized) {
        return {
          name: cleanProgramNameLine(parts.slice(0, -1).join(' ')),
          rawFreq: candidateFreq,
        };
      }
    }
  }
  if (line.includes('|')) {
    const parts = line
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const candidateFreq = parts[parts.length - 1];
      if (parseFrequencyLine(candidateFreq).recognized) {
        return {
          name: cleanProgramNameLine(parts.slice(0, -1).join(' ')),
          rawFreq: candidateFreq,
        };
      }
    }
  }
  return null;
}

export function parsePlainTextCatalog(rawContent: string): TextCatalogParseResult {
  const sanitized = rawContent.replace(/^\uFEFF/, '');
  const rawLines = sanitized.split(/\r\n|\n|\r/);

  const nonEmpty: Array<{ lineNumber: number; text: string; hadBlankBefore: boolean }> = [];
  let ignoredLines = 0;
  let sawBlank = true;

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const trimmed = rawLines[idx].trim();
    if (isDecorativeLine(trimmed)) {
      if (trimmed) ignoredLines += 1;
      sawBlank = true;
      continue;
    }
    nonEmpty.push({
      lineNumber: idx + 1,
      text: trimmed,
      hadBlankBefore: sawBlank,
    });
    sawBlank = false;
  }

  const items: ParsedTextProgram[] = [];
  let i = 0;
  let seq = 0;

  while (i < nonEmpty.length) {
    const current = nonEmpty[i];
    const next = i + 1 < nonEmpty.length ? nonEmpty[i + 1] : null;

    // Primary layout: Line 1 = Program Name, Line 2 (directly below) = Frequency
    if (next) {
      const nextParsed = parseFrequencyLine(next.text);
      const inlineCurr = tryInlineSplit(current.text);

      // If current line uses explicit inline tab/pipe and next line is NOT a frequency (starts a new block), parse inline
      if (inlineCurr && !nextParsed.recognized && next.hadBlankBefore) {
        const freq = parseFrequencyLine(inlineCurr.rawFreq);
        seq += 1;
        items.push({
          id: `txt-${seq}`,
          lineNumber: current.lineNumber,
          name: inlineCurr.name,
          rawFrequency: inlineCurr.rawFreq,
          frequencyType: freq.frequencyType,
          daysOfWeek: freq.daysOfWeek,
          isSpecial: freq.isSpecial,
          recognized: freq.recognized,
        });
        i += 1;
        continue;
      }

      const name = cleanProgramNameLine(current.text);
      seq += 1;
      items.push({
        id: `txt-${seq}`,
        lineNumber: current.lineNumber,
        name: name || current.text,
        rawFrequency: next.text,
        frequencyType: nextParsed.frequencyType,
        daysOfWeek: nextParsed.daysOfWeek,
        isSpecial: nextParsed.isSpecial,
        recognized: nextParsed.recognized,
        warning: nextParsed.recognized
          ? undefined
          : `Frecuencia no reconocida ("${next.text}"). Selecciona una antes de importar.`,
      });
      i += 2;
      continue;
    }

    // Trailing single line without a line below it
    const inlineCurr = tryInlineSplit(current.text);
    if (inlineCurr) {
      const freq = parseFrequencyLine(inlineCurr.rawFreq);
      seq += 1;
      items.push({
        id: `txt-${seq}`,
        lineNumber: current.lineNumber,
        name: inlineCurr.name,
        rawFrequency: inlineCurr.rawFreq,
        frequencyType: freq.frequencyType,
        daysOfWeek: freq.daysOfWeek,
        isSpecial: freq.isSpecial,
        recognized: freq.recognized,
      });
    } else {
      const name = cleanProgramNameLine(current.text);
      seq += 1;
      items.push({
        id: `txt-${seq}`,
        lineNumber: current.lineNumber,
        name: name || current.text,
        rawFrequency: '',
        frequencyType: 'L-V',
        daysOfWeek: [1, 2, 3, 4, 5],
        isSpecial: false,
        recognized: false,
        warning: 'Falta la línea de frecuencia debajo de este programa.',
      });
    }
    i += 1;
  }

  return { items, ignoredLines };
}
