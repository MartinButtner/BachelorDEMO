import type { Tooth, ToothStatus } from '../../models';

export const examinationFields = {
  medicalHistory: 'Anamnese / medicin', symptoms: 'Symptomer', mucosa: 'Slimhinder',
  periodontal: 'Parodontal status', oralHygiene: 'Mundhygiejne', occlusion: 'Bid / kæbeled',
  assessment: 'Samlet vurdering', plan: 'Plan / aftaler',
} as const;
export const statusLabels: Record<ToothStatus, string> = {
  healthy: 'Sund', caries: 'Caries', filling: 'Fyldning', crown: 'Krone',
  root: 'Rodbehandlet', missing: 'Manglende tand', implant: 'Implantat',
};
export const surfaceLabels = { mesial: 'Mesial', distal: 'Distal', occlusal: 'Okklusal / incisal', buccal: 'Bukkal / facial', lingual: 'Lingual / palatinal' } as const;
export type Surface = keyof typeof surfaceLabels;
export interface ToothFinding {
  tooth: string | null; surfaces: Surface[]; status: ToothStatus | null;
  description: string; source: string; warning?: string | null;
}
export type StatusExamination = Record<keyof typeof examinationFields, string | null> & { findings: ToothFinding[]; warnings?: string[] };
export const emptyExamination = (): StatusExamination => ({
  medicalHistory: null, symptoms: null, mucosa: null, periodontal: null,
  oralHygiene: null, occlusion: null, assessment: null, plan: null, findings: [],
});
export const toothNumbers = [18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28,48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38];
export function toHaderup(number: number): string {
  const n = number % 10;
  return ({ 1: `${n}+`, 2: `+${n}`, 3: `-${n}`, 4: `${n}-` } as Record<number, string>)[Math.floor(number / 10)] ?? '';
}
export function toFdi(notation: string | null): number | null {
  const value = notation?.replace(/−/g, '-').replace(/\s/g, '') ?? '';
  if (/^[+-][1-8]$/.test(value)) return (value[0] === '+' ? 20 : 30) + Number(value[1]);
  if (/^[1-8][+-]$/.test(value)) return (value[1] === '+' ? 10 : 40) + Number(value[0]);
  return null;
}
export function isExamination(value: unknown): value is StatusExamination {
  if (!value || typeof value !== 'object') return false;
  const exam = value as StatusExamination;
  return Object.keys(examinationFields).every(key => exam[key as keyof typeof examinationFields] === null || typeof exam[key as keyof typeof examinationFields] === 'string')
    && Array.isArray(exam.findings) && exam.findings.length <= 64 && exam.findings.every(f => f &&
      (f.tooth === null || toFdi(f.tooth) !== null) && (f.status === null || Object.hasOwn(statusLabels, f.status)) &&
      Array.isArray(f.surfaces) && f.surfaces.every(s => Object.hasOwn(surfaceLabels, s)) &&
      typeof f.description === 'string' && typeof f.source === 'string');
}
export interface ToothPatch { number: number; status: ToothStatus; surfaces: Tooth['surfaces'] }
// Surface patches contain only dictated surfaces. The backend merges them with the saved chart.
export function toothPatches(findings: ToothFinding[]): ToothPatch[] {
  const patches = new Map<number, ToothPatch>();
  for (const finding of findings) {
    const number = toFdi(finding.tooth);
    if (number === null || !finding.status) continue;
    const patch = patches.get(number) ?? { number, status: finding.status, surfaces: {} };
    // Caries remains visible when another surface already has a filling.
    if (finding.status === 'caries') patch.status = 'caries';
    for (const surface of finding.surfaces) patch.surfaces[surface] = finding.status;
    patches.set(number, patch);
  }
  return [...patches.values()];
}
export function draftError(exam: StatusExamination): string | null {
  if (exam.findings.some(f => toFdi(f.tooth) === null)) return 'Vælg en entydig Haderup-tand for hvert tandfund, eller fjern rækken.';
  if (exam.findings.some(f => !f.description.trim())) return 'Skriv en beskrivelse for hvert tandfund.';
  for (const number of toothNumbers) {
    const rows = exam.findings.filter(f => toFdi(f.tooth) === number && f.status);
    for (const row of rows) for (const other of rows) {
      if (row.status !== other.status && (!row.surfaces.length || !other.surfaces.length || row.surfaces.some(s => other.surfaces.includes(s))))
        return `Modstridende markeringer på ${toHaderup(number)}. Ret status eller flader inden godkendelse.`;
    }
  }
  return null;
}
export function journalNote(exam: StatusExamination) {
  const line = (label: string, value: string | null) => value?.trim() ? `${label}: ${value.trim()}` : '';
  return {
    providerInitials: 'MK', serviceCode: '',
    subjective: [line('Anamnese / medicin', exam.medicalHistory), line('Symptomer', exam.symptoms)].filter(Boolean).join('\n'),
    objective: ['Statusundersøgelse', ...(['mucosa', 'periodontal', 'oralHygiene', 'occlusion'] as const).map(key => line(examinationFields[key], exam[key])),
      ...exam.findings.map(f => `Tand ${f.tooth}${f.surfaces.length ? ' (' + f.surfaces.map(s => surfaceLabels[s]).join(', ') + ')' : ''}: ${f.description}`)].filter(Boolean).join('\n'),
    assessment: exam.assessment?.trim() ?? '', plan: exam.plan?.trim() ?? '',
  };
}
