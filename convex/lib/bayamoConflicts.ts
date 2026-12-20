export const RADIO_BAYAMO_STATION_KEY = 'cmkx_radio_bayamo';

export interface BayamoZoneRow {
  no: string;
  zona: string;
  cantidadObras: number | null;
  porcientoObras: number | null;
  cantidadAutores: number | null;
  porcientoAutores: number | null;
  cantidadInterpretes: number | null;
  porcientoInterpretes: number | null;
}

export interface BayamoTopWorkRow {
  no: string;
  titulo: string;
  interprete: string;
  nacInterprete: string;
  autor: string;
  nacAutor: string;
  frecuencia: number | null;
}

export interface BayamoTopAuthorRow {
  no: string;
  autor: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

export interface BayamoTopInterpreterRow {
  no: string;
  interprete: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

export interface BayamoTopGenreRow {
  no: string;
  genero: string;
  nac: string;
  cantidad: number | null;
  frecuencia: number | null;
}

export interface GeneralReportSnapshot {
  sourceFileName: string;
  zones: BayamoZoneRow[];
  topWorks: BayamoTopWorkRow[];
  topAuthors: BayamoTopAuthorRow[];
  topInterpreters: BayamoTopInterpreterRow[];
  topGenres: BayamoTopGenreRow[];
}

export interface ValidationConfigSnapshot {
  specialistName: string;
  specialistRole: string;
  programmingChiefName: string;
  programmingChiefRole: string;
}

export interface BayamoActorInfo {
  mode: 'user' | 'specialist';
  username: string;
  updatedAt: string;
}

export interface DetectedFieldConflict {
  fieldPath: string;
  fieldLabel: string;
  baseValueJson?: string;
  officialValueJson: string;
  officialDisplay: string;
  officialByUsername: string;
  officialUpdatedAt: string;
  proposedValueJson: string;
  proposedDisplay: string;
  proposedByUsername: string;
  proposedUpdatedAt: string;
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function formatScalarDisplay(val: unknown): string {
  if (val === null || val === undefined || val === '') return '(vacío)';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

function normalizeZoneKey(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const VALIDATION_FIELD_LABELS: Record<keyof ValidationConfigSnapshot, string> = {
  programmingChiefName: 'Jefe de Programación · Nombre y apellidos',
  programmingChiefRole: 'Jefe de Programación · Cargo',
  specialistName: 'Especialista / Coordinador · Nombre y apellidos',
  specialistRole: 'Especialista / Coordinador · Cargo',
};

/**
 * 3-way merge for CMKX Radio Bayamo validation signatures.
 * Guarantees a SINGLE official object where Especialista always remains official
 * on incompatible same-field edits and Producción's differing edit is emitted
 * as a proposal for the separate bayamoSyncConflicts table.
 */
export function mergeBayamoValidationConfig(params: {
  base: ValidationConfigSnapshot | null;
  existing: ValidationConfigSnapshot;
  existingActor: { username: string; updatedAt: string; assumeSpecialistIfUnknown?: boolean };
  incoming: ValidationConfigSnapshot;
  incomingActor: BayamoActorInfo;
}): {
  merged: ValidationConfigSnapshot;
  conflicts: DetectedFieldConflict[];
  anyChangeToOfficial: boolean;
} {
  const { base, existing, existingActor, incoming, incomingActor } = params;
  const merged: ValidationConfigSnapshot = { ...existing };
  const conflicts: DetectedFieldConflict[] = [];
  let anyChangeToOfficial = false;

  const keys: Array<keyof ValidationConfigSnapshot> = [
    'programmingChiefName',
    'programmingChiefRole',
    'specialistName',
    'specialistRole',
  ];

  for (const key of keys) {
    const extVal = existing[key];
    const incVal = incoming[key];
    if (extVal === incVal) continue;

    if (base) {
      const baseVal = base[key];
      const extChanged = extVal !== baseVal;
      const incChanged = incVal !== baseVal;

      if (!extChanged && incChanged) {
        merged[key] = incVal;
        anyChangeToOfficial = true;
        continue;
      }
      if (extChanged && !incChanged) {
        // Keep existing official change; incoming didn't touch this field
        continue;
      }
      // Both changed incompatibly -> Especialista is ALWAYS official, Producción is proposal
      if (incomingActor.mode === 'specialist') {
        merged[key] = incVal;
        anyChangeToOfficial = true;
        conflicts.push({
          fieldPath: `validation:${key}`,
          fieldLabel: VALIDATION_FIELD_LABELS[key],
          baseValueJson: JSON.stringify(baseVal),
          officialValueJson: JSON.stringify(incVal),
          officialDisplay: formatScalarDisplay(incVal),
          officialByUsername: incomingActor.username,
          officialUpdatedAt: incomingActor.updatedAt,
          proposedValueJson: JSON.stringify(extVal),
          proposedDisplay: formatScalarDisplay(extVal),
          proposedByUsername: existingActor.username,
          proposedUpdatedAt: existingActor.updatedAt,
        });
      } else {
        // Producción pushing over Especialista's official change -> keep existing official
        conflicts.push({
          fieldPath: `validation:${key}`,
          fieldLabel: VALIDATION_FIELD_LABELS[key],
          baseValueJson: JSON.stringify(baseVal),
          officialValueJson: JSON.stringify(extVal),
          officialDisplay: formatScalarDisplay(extVal),
          officialByUsername: existingActor.username,
          officialUpdatedAt: existingActor.updatedAt,
          proposedValueJson: JSON.stringify(incVal),
          proposedDisplay: formatScalarDisplay(incVal),
          proposedByUsername: incomingActor.username,
          proposedUpdatedAt: incomingActor.updatedAt,
        });
      }
    } else {
      // No base snapshot found (e.g., concurrent first write from offline devices or legacy doc)
      if (incomingActor.mode === 'specialist') {
        merged[key] = incVal;
        anyChangeToOfficial = true;
        if (
          existingActor.username !== incomingActor.username &&
          existingActor.updatedAt
        ) {
          conflicts.push({
            fieldPath: `validation:${key}`,
            fieldLabel: VALIDATION_FIELD_LABELS[key],
            officialValueJson: JSON.stringify(incVal),
            officialDisplay: formatScalarDisplay(incVal),
            officialByUsername: incomingActor.username,
            officialUpdatedAt: incomingActor.updatedAt,
            proposedValueJson: JSON.stringify(extVal),
            proposedDisplay: formatScalarDisplay(extVal),
            proposedByUsername: existingActor.username,
            proposedUpdatedAt: existingActor.updatedAt,
          });
        }
      } else {
        // Producción pushing without base while another user already wrote:
        // preserve existing official value if updated by someone else; save Producción as proposal
        if (existingActor.username === incomingActor.username && !existingActor.assumeSpecialistIfUnknown) {
          merged[key] = incVal;
          anyChangeToOfficial = true;
        } else {
          conflicts.push({
            fieldPath: `validation:${key}`,
            fieldLabel: VALIDATION_FIELD_LABELS[key],
            officialValueJson: JSON.stringify(extVal),
            officialDisplay: formatScalarDisplay(extVal),
            officialByUsername: existingActor.username,
            officialUpdatedAt: existingActor.updatedAt,
            proposedValueJson: JSON.stringify(incVal),
            proposedDisplay: formatScalarDisplay(incVal),
            proposedByUsername: incomingActor.username,
            proposedUpdatedAt: incomingActor.updatedAt,
          });
        }
      }
    }
  }

  return { merged, conflicts, anyChangeToOfficial };
}

const ZONE_COL_LABELS: Record<keyof BayamoZoneRow, string> = {
  no: 'No',
  zona: 'Zona geográfica',
  cantidadObras: 'Obras (acum.)',
  porcientoObras: '% Obras',
  cantidadAutores: 'Autores (acum.)',
  porcientoAutores: '% Autores',
  cantidadInterpretes: 'Intérpretes (acum.)',
  porcientoInterpretes: '% Intérpretes',
};

const WORK_COL_LABELS: Record<keyof BayamoTopWorkRow, string> = {
  no: 'No',
  titulo: 'Título',
  interprete: 'Intérprete',
  nacInterprete: 'Nac. Intérprete',
  autor: 'Autor',
  nacAutor: 'Nac. Autor',
  frecuencia: 'Frecuencia',
};

const AUTHOR_COL_LABELS: Record<keyof BayamoTopAuthorRow, string> = {
  no: 'No',
  autor: 'Autor',
  nac: 'Nac.',
  cantidad: 'Cant.',
  frecuencia: 'Frecuencia',
};

const INTERPRETER_COL_LABELS: Record<keyof BayamoTopInterpreterRow, string> = {
  no: 'No',
  interprete: 'Intérprete',
  nac: 'Nac.',
  cantidad: 'Cant.',
  frecuencia: 'Frecuencia',
};

const GENRE_COL_LABELS: Record<keyof BayamoTopGenreRow, string> = {
  no: 'No',
  genero: 'Género',
  nac: 'Nac.',
  cantidad: 'Cant.',
  frecuencia: 'Frecuencia',
};

type ArrayTableKey = 'topWorks' | 'topAuthors' | 'topInterpreters' | 'topGenres';

const TABLE_NAMES_ES: Record<'zones' | ArrayTableKey, string> = {
  zones: 'Tabla 1 · Zonas geográficas',
  topWorks: 'Tabla 2 · Obras más difundidas',
  topAuthors: 'Tabla 3 · Autores más difundidos',
  topInterpreters: 'Tabla 4 · Intérpretes más difundidos',
  topGenres: 'Tabla 5 · Géneros más difundidos',
};

function summarizeTableRows(section: 'zones' | ArrayTableKey, rows: unknown[]): string {
  if (rows.length === 0) return '0 filas';
  if (section === 'zones') {
    const ext = (rows as BayamoZoneRow[]).find((r) =>
      normalizeZoneKey(r.zona).includes('extranj')
    );
    const cuba = (rows as BayamoZoneRow[]).find((r) =>
      normalizeZoneKey(r.zona) === 'cuba'
    );
    return `${rows.length} zonas${cuba ? ` (Cuba: ${cuba.cantidadObras ?? 0} obras)` : ''}${ext ? ` · Ext.: ${ext.cantidadObras ?? 0}` : ''}`;
  }
  const first = rows[0] as Record<string, unknown>;
  const label = String(
    first?.titulo || first?.autor || first?.interprete || first?.genero || ''
  ).slice(0, 36);
  return `${rows.length} filas${label ? ` (1.º ${label})` : ''}`;
}

/**
 * 3-way merge for CMKX Radio Bayamo Generales monthly reports.
 * - Non-conflicting cell/table updates merge cleanly without creating conflicts.
 * - Incompatible edits to the same datum ALWAYS preserve Especialista's value as the
 *   SINGLE official value in Convex, storing Producción's differing edit as a proposal
 *   in bayamoSyncConflicts.
 */
export function mergeBayamoGeneralReport(params: {
  base: GeneralReportSnapshot | null;
  existing: GeneralReportSnapshot;
  existingActor: BayamoActorInfo;
  incoming: GeneralReportSnapshot;
  incomingActor: BayamoActorInfo;
}): {
  merged: GeneralReportSnapshot;
  conflicts: DetectedFieldConflict[];
  anyChangeToOfficial: boolean;
} {
  const { base, existing, existingActor, incoming, incomingActor } = params;

  const merged: GeneralReportSnapshot = {
    sourceFileName: existing.sourceFileName,
    zones: existing.zones.map((r) => ({ ...r })),
    topWorks: existing.topWorks.map((r) => ({ ...r })),
    topAuthors: existing.topAuthors.map((r) => ({ ...r })),
    topInterpreters: existing.topInterpreters.map((r) => ({ ...r })),
    topGenres: existing.topGenres.map((r) => ({ ...r })),
  };
  const conflicts: DetectedFieldConflict[] = [];
  let anyChangeToOfficial = false;

  const pushConflict = (
    fieldPath: string,
    fieldLabel: string,
    baseVal: unknown,
    extVal: unknown,
    incVal: unknown,
    applyInc: () => void
  ) => {
    const extDisplay = formatScalarDisplay(extVal);
    const incDisplay = formatScalarDisplay(incVal);

    if (incomingActor.mode === 'specialist') {
      applyInc();
      anyChangeToOfficial = true;
      conflicts.push({
        fieldPath,
        fieldLabel,
        baseValueJson: baseVal !== undefined ? JSON.stringify(baseVal) : undefined,
        officialValueJson: JSON.stringify(incVal),
        officialDisplay: incDisplay,
        officialByUsername: incomingActor.username,
        officialUpdatedAt: incomingActor.updatedAt,
        proposedValueJson: JSON.stringify(extVal),
        proposedDisplay: extDisplay,
        proposedByUsername: existingActor.username,
        proposedUpdatedAt: existingActor.updatedAt,
      });
    } else {
      // Producción pushing over Especialista's official change -> keep Especialista official
      conflicts.push({
        fieldPath,
        fieldLabel,
        baseValueJson: baseVal !== undefined ? JSON.stringify(baseVal) : undefined,
        officialValueJson: JSON.stringify(extVal),
        officialDisplay: extDisplay,
        officialByUsername: existingActor.username,
        officialUpdatedAt: existingActor.updatedAt,
        proposedValueJson: JSON.stringify(incVal),
        proposedDisplay: incDisplay,
        proposedByUsername: incomingActor.username,
        proposedUpdatedAt: incomingActor.updatedAt,
      });
    }
  };

  // Source filename merge (silently pick changed side or specialist)
  if (existing.sourceFileName !== incoming.sourceFileName) {
    if (base && existing.sourceFileName === base.sourceFileName) {
      merged.sourceFileName = incoming.sourceFileName;
      anyChangeToOfficial = true;
    } else if (incomingActor.mode === 'specialist') {
      merged.sourceFileName = incoming.sourceFileName;
      anyChangeToOfficial = true;
    }
  }

  // --- 1. Merge Zones (Tabla 1) ---
  if (!stableEqual(existing.zones, incoming.zones)) {
    if (base && stableEqual(existing.zones, base.zones)) {
      merged.zones = incoming.zones.map((r) => ({ ...r }));
      anyChangeToOfficial = true;
    } else if (base && stableEqual(incoming.zones, base.zones)) {
      // Keep existing
    } else {
      const extKeys = existing.zones.map((z) => normalizeZoneKey(z.zona));
      const incKeys = incoming.zones.map((z) => normalizeZoneKey(z.zona));
      const baseKeys = base ? base.zones.map((z) => normalizeZoneKey(z.zona)) : null;
      const sameStructure =
        extKeys.length === incKeys.length &&
        extKeys.every((k, i) => k && k === incKeys[i]) &&
        (!baseKeys || (baseKeys.length === extKeys.length && baseKeys.every((k, i) => k === extKeys[i])));

      if (sameStructure) {
        const zoneCols: Array<keyof BayamoZoneRow> = [
          'no',
          'cantidadObras',
          'porcientoObras',
          'cantidadAutores',
          'porcientoAutores',
          'cantidadInterpretes',
          'porcientoInterpretes',
        ];
        for (let idx = 0; idx < existing.zones.length; idx += 1) {
          const zKey = extKeys[idx];
          const zLabel = existing.zones[idx].zona;
          const extRow = existing.zones[idx];
          const incRow = incoming.zones[idx];
          const baseRow = base?.zones[idx];

          for (const col of zoneCols) {
            const ev = extRow[col];
            const iv = incRow[col];
            if (stableEqual(ev, iv)) continue;

            if (baseRow) {
              const bv = baseRow[col];
              const eChg = !stableEqual(ev, bv);
              const iChg = !stableEqual(iv, bv);
              if (!eChg && iChg) {
                (merged.zones[idx] as unknown as Record<string, unknown>)[col] = iv;
                anyChangeToOfficial = true;
                continue;
              }
              if (eChg && !iChg) continue;
              pushConflict(
                `zones:${zKey}:${col}`,
                `Tabla 1 · ${zLabel} · ${ZONE_COL_LABELS[col]}`,
                bv,
                ev,
                iv,
                () => {
                  (merged.zones[idx] as unknown as Record<string, unknown>)[col] = iv;
                }
              );
            } else {
              // No base: same-actor consecutive edit vs cross-actor conflict
              if (existingActor.mode === incomingActor.mode) {
                (merged.zones[idx] as unknown as Record<string, unknown>)[col] = iv;
                anyChangeToOfficial = true;
              } else {
                pushConflict(
                  `zones:${zKey}:${col}`,
                  `Tabla 1 · ${zLabel} · ${ZONE_COL_LABELS[col]}`,
                  undefined,
                  ev,
                  iv,
                  () => {
                    (merged.zones[idx] as unknown as Record<string, unknown>)[col] = iv;
                  }
                );
              }
            }
          }
        }
      } else {
        // Different zone row structure (e.g. concurrent full DOCX re-imports)
        if (!base && existingActor.mode === incomingActor.mode) {
          merged.zones = incoming.zones.map((r) => ({ ...r }));
          anyChangeToOfficial = true;
        } else {
          const extSummary = summarizeTableRows('zones', existing.zones);
          const incSummary = summarizeTableRows('zones', incoming.zones);
          const applyInc = () => {
            merged.zones = incoming.zones.map((r) => ({ ...r }));
          };
          if (incomingActor.mode === 'specialist') {
            applyInc();
            anyChangeToOfficial = true;
            conflicts.push({
              fieldPath: 'table:zones',
              fieldLabel: `${TABLE_NAMES_ES.zones} (estructura completa)`,
              baseValueJson: base ? JSON.stringify(base.zones) : undefined,
              officialValueJson: JSON.stringify(incoming.zones),
              officialDisplay: incSummary,
              officialByUsername: incomingActor.username,
              officialUpdatedAt: incomingActor.updatedAt,
              proposedValueJson: JSON.stringify(existing.zones),
              proposedDisplay: extSummary,
              proposedByUsername: existingActor.username,
              proposedUpdatedAt: existingActor.updatedAt,
            });
          } else {
            conflicts.push({
              fieldPath: 'table:zones',
              fieldLabel: `${TABLE_NAMES_ES.zones} (estructura completa)`,
              baseValueJson: base ? JSON.stringify(base.zones) : undefined,
              officialValueJson: JSON.stringify(existing.zones),
              officialDisplay: extSummary,
              officialByUsername: existingActor.username,
              officialUpdatedAt: existingActor.updatedAt,
              proposedValueJson: JSON.stringify(incoming.zones),
              proposedDisplay: incSummary,
              proposedByUsername: incomingActor.username,
              proposedUpdatedAt: incomingActor.updatedAt,
            });
          }
        }
      }
    }
  }

  // --- 2..5 Merge Array Tables (Top Works, Authors, Interpreters, Genres) ---
  const arraySpecs: Array<{
    key: ArrayTableKey;
    primaryField: string;
    cols: string[];
    labels: Record<string, string>;
  }> = [
    {
      key: 'topWorks',
      primaryField: 'titulo',
      cols: ['no', 'titulo', 'interprete', 'nacInterprete', 'autor', 'nacAutor', 'frecuencia'],
      labels: WORK_COL_LABELS,
    },
    {
      key: 'topAuthors',
      primaryField: 'autor',
      cols: ['no', 'autor', 'nac', 'cantidad', 'frecuencia'],
      labels: AUTHOR_COL_LABELS,
    },
    {
      key: 'topInterpreters',
      primaryField: 'interprete',
      cols: ['no', 'interprete', 'nac', 'cantidad', 'frecuencia'],
      labels: INTERPRETER_COL_LABELS,
    },
    {
      key: 'topGenres',
      primaryField: 'genero',
      cols: ['no', 'genero', 'nac', 'cantidad', 'frecuencia'],
      labels: GENRE_COL_LABELS,
    },
  ];

  for (const spec of arraySpecs) {
    const extRows = existing[spec.key] as unknown as Array<Record<string, unknown>>;
    const incRows = incoming[spec.key] as unknown as Array<Record<string, unknown>>;
    const baseRows = base ? (base[spec.key] as unknown as Array<Record<string, unknown>>) : null;

    if (stableEqual(extRows, incRows)) continue;

    if (baseRows && stableEqual(extRows, baseRows)) {
      (merged as unknown as Record<string, unknown>)[spec.key] = incRows.map((r) => ({ ...r }));
      anyChangeToOfficial = true;
      continue;
    }
    if (baseRows && stableEqual(incRows, baseRows)) {
      continue;
    }

    const sameLength =
      extRows.length === incRows.length &&
      (!baseRows || baseRows.length === extRows.length);

    if (sameLength && extRows.length > 0) {
      const mergedRows = (merged[spec.key] as unknown as Array<Record<string, unknown>>);
      for (let idx = 0; idx < extRows.length; idx += 1) {
        const er = extRows[idx];
        const ir = incRows[idx];
        const br = baseRows?.[idx];
        const rowName = String(
          er[spec.primaryField] || ir[spec.primaryField] || `Fila ${idx + 1}`
        ).slice(0, 40);

        for (const col of spec.cols) {
          const ev = er[col];
          const iv = ir[col];
          if (stableEqual(ev, iv)) continue;

          if (br) {
            const bv = br[col];
            const eChg = !stableEqual(ev, bv);
            const iChg = !stableEqual(iv, bv);
            if (!eChg && iChg) {
              mergedRows[idx][col] = iv;
              anyChangeToOfficial = true;
              continue;
            }
            if (eChg && !iChg) continue;
            pushConflict(
              `${spec.key}:row:${idx}:${col}`,
              `${TABLE_NAMES_ES[spec.key]} · Fila ${idx + 1} (${rowName}) · ${spec.labels[col] || col}`,
              bv,
              ev,
              iv,
              () => {
                mergedRows[idx][col] = iv;
              }
            );
          } else if (existingActor.mode === incomingActor.mode) {
            mergedRows[idx][col] = iv;
            anyChangeToOfficial = true;
          } else {
            pushConflict(
              `${spec.key}:row:${idx}:${col}`,
              `${TABLE_NAMES_ES[spec.key]} · Fila ${idx + 1} (${rowName}) · ${spec.labels[col] || col}`,
              undefined,
              ev,
              iv,
              () => {
                mergedRows[idx][col] = iv;
              }
            );
          }
        }
      }
    } else {
      // Incompatible table lengths / full replacement
      if (!baseRows && existingActor.mode === incomingActor.mode) {
        (merged as unknown as Record<string, unknown>)[spec.key] = incRows.map((r) => ({ ...r }));
        anyChangeToOfficial = true;
      } else {
        const extSummary = summarizeTableRows(spec.key, extRows);
        const incSummary = summarizeTableRows(spec.key, incRows);
        const applyInc = () => {
          (merged as unknown as Record<string, unknown>)[spec.key] = incRows.map((r) => ({ ...r }));
        };
        if (incomingActor.mode === 'specialist') {
          applyInc();
          anyChangeToOfficial = true;
          conflicts.push({
            fieldPath: `table:${spec.key}`,
            fieldLabel: `${TABLE_NAMES_ES[spec.key]} (tabla completa)`,
            baseValueJson: baseRows ? JSON.stringify(baseRows) : undefined,
            officialValueJson: JSON.stringify(incRows),
            officialDisplay: incSummary,
            officialByUsername: incomingActor.username,
            officialUpdatedAt: incomingActor.updatedAt,
            proposedValueJson: JSON.stringify(extRows),
            proposedDisplay: extSummary,
            proposedByUsername: existingActor.username,
            proposedUpdatedAt: existingActor.updatedAt,
          });
        } else {
          conflicts.push({
            fieldPath: `table:${spec.key}`,
            fieldLabel: `${TABLE_NAMES_ES[spec.key]} (tabla completa)`,
            baseValueJson: baseRows ? JSON.stringify(baseRows) : undefined,
            officialValueJson: JSON.stringify(extRows),
            officialDisplay: extSummary,
            officialByUsername: existingActor.username,
            officialUpdatedAt: existingActor.updatedAt,
            proposedValueJson: JSON.stringify(incRows),
            proposedDisplay: incSummary,
            proposedByUsername: incomingActor.username,
            proposedUpdatedAt: incomingActor.updatedAt,
          });
        }
      }
    }
  }

  return { merged, conflicts, anyChangeToOfficial };
}

/**
 * Applies a single field/table conflict resolution ('apply_production') cleanly onto
 * the current official validation config without touching unrelated fields.
 */
export function applyValidationConflictResolution(
  current: ValidationConfigSnapshot,
  fieldPath: string,
  proposedValueJson: string
): ValidationConfigSnapshot {
  const next = { ...current };
  const parsed = JSON.parse(proposedValueJson) as string;
  const field = fieldPath.replace(/^validation:/, '') as keyof ValidationConfigSnapshot;
  if (
    field === 'programmingChiefName' ||
    field === 'programmingChiefRole' ||
    field === 'specialistName' ||
    field === 'specialistRole'
  ) {
    next[field] = typeof parsed === 'string' ? parsed : String(parsed ?? '');
  }
  return next;
}

/**
 * Applies a single field/table conflict resolution ('apply_production') cleanly onto
 * the current official Generales report without overwriting newer edits on other fields.
 */
export function applyGeneralReportConflictResolution(
  current: GeneralReportSnapshot,
  fieldPath: string,
  proposedValueJson: string
): GeneralReportSnapshot {
  const next: GeneralReportSnapshot = {
    sourceFileName: current.sourceFileName,
    zones: current.zones.map((r) => ({ ...r })),
    topWorks: current.topWorks.map((r) => ({ ...r })),
    topAuthors: current.topAuthors.map((r) => ({ ...r })),
    topInterpreters: current.topInterpreters.map((r) => ({ ...r })),
    topGenres: current.topGenres.map((r) => ({ ...r })),
  };

  const value = JSON.parse(proposedValueJson);

  if (fieldPath === 'table:zones' && Array.isArray(value)) {
    next.zones = value as BayamoZoneRow[];
    return next;
  }

  if (fieldPath.startsWith('table:')) {
    const tableKey = fieldPath.slice('table:'.length) as ArrayTableKey;
    if (
      (tableKey === 'topWorks' ||
        tableKey === 'topAuthors' ||
        tableKey === 'topInterpreters' ||
        tableKey === 'topGenres') &&
      Array.isArray(value)
    ) {
      (next as unknown as Record<string, unknown>)[tableKey] = value;
    }
    return next;
  }

  if (fieldPath.startsWith('zones:')) {
    const parts = fieldPath.split(':');
    const zKey = parts[1];
    const col = parts[2] as keyof BayamoZoneRow;
    const idx = next.zones.findIndex((z) => normalizeZoneKey(z.zona) === zKey);
    if (idx >= 0 && col) {
      (next.zones[idx] as unknown as Record<string, unknown>)[col] = value;
    }
    return next;
  }

  const rowMatch = /^(topWorks|topAuthors|topInterpreters|topGenres):row:(\d+):([a-zA-Z0-9_]+)$/.exec(
    fieldPath
  );
  if (rowMatch) {
    const tableKey = rowMatch[1] as ArrayTableKey;
    const idx = Number.parseInt(rowMatch[2], 10);
    const col = rowMatch[3];
    const targetRows = next[tableKey] as unknown as Array<Record<string, unknown>>;
    if (idx >= 0 && idx < targetRows.length) {
      targetRows[idx][col] = value;
    }
  }

  return next;
}
