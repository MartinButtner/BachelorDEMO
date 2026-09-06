import { useOdontogram, useToothHistory } from './useOdontogram';
import { useClinicStore } from '../../store/clinicStore';
import type { Tooth, ToothStatus } from '../../models';
import { statusLabels as labels, surfaceLabels, toothPatches, toFdi, type ToothFinding } from '../ai/statusExamination';

const surfaces = { mesial: 'M', distal: 'D', occlusal: 'O', buccal: 'B', lingual: 'L' };
const cycle: ToothStatus[] = ['healthy', 'caries', 'filling'];
export function Odontogram({ patientId, draftFindings = [], readOnly = false }: {
  patientId: string; draftFindings?: ToothFinding[]; readOnly?: boolean;
}) {
  const { selectedTooth, selectTooth } = useClinicStore();
  const { data: savedTeeth = [], isLoading, isError, setStatus, isSaving } = useOdontogram(patientId);
  const patches = toothPatches(draftFindings);
  const teeth = savedTeeth.map(t => {
    const patch = patches.find(p => p.number === t.number);
    return patch ? { ...t, status: patch.status, surfaces: { ...t.surfaces, ...patch.surfaces } } : t;
  });
  const tooth = teeth.find(t => t.number === selectedTooth);
  const selectedFindings = draftFindings.filter(f => toFdi(f.tooth) === selectedTooth);
  const history = useToothHistory(patientId, selectedTooth);
  function cycleSurface(surface: string) {
    if (!tooth || readOnly || isSaving) return;
    const current = tooth.surfaces?.[surface] || 'healthy';
    const next = cycle[(cycle.indexOf(current) + 1) % cycle.length];
    setStatus(tooth.number, tooth.status, { ...tooth.surfaces, [surface]: next });
  }
  return <section className="odontogram panel">
    <div className="panel-head"><span><h2>Tandstatus</h2><p>Haderups nomenklatur · klik på en tand</p></span><div className="legend">{Object.entries(labels).map(([key, value]) => <i key={key} className={key}>{value}</i>)}</div></div>
    {readOnly && <p className="draft-chart-help">Stiplet ramme = fund fra denne optagelse. Farver viser foreslået status og flader. Øvrige tænder viser det eksisterende demotandkort.</p>}
    {isLoading ? <p className="inline-state">Henter tandkort…</p> : isError ? <p className="inline-state error">Tandkortet kunne ikke hentes. Kontrollér journalservicen på port 8082.</p> : <>
      <div className="jaw-guide"><b>Patientens højre</b><span>OVERKÆBE (+)</span><b>Patientens venstre</b></div>
      <div className="teeth">{teeth.slice(0, 16).map(t => <ToothButton key={t.number} tooth={t} selected={selectedTooth} select={selectTooth} findings={draftFindings.filter(f => toFdi(f.tooth) === t.number)} />)}
        <div className="lower-guide"><span>UNDERKÆBE (−)</span></div>
        {teeth.slice(16).map(t => <ToothButton key={t.number} tooth={t} selected={selectedTooth} select={selectTooth} findings={draftFindings.filter(f => toFdi(f.tooth) === t.number)} />)}
      </div>
      <div className="tooth-inspector"><div className="tooth-detail"><b>Tand {tooth?.notation}</b>
        <label>Samlet status<select disabled={readOnly || isSaving} value={tooth?.status || 'healthy'} onChange={e => setStatus(selectedTooth, e.target.value, tooth?.surfaces)}>{Object.entries(labels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
      </div>
        <div className="surface-picker"><span>FLADER</span>{Object.entries(surfaces).map(([key, label]) => <button key={key} disabled={readOnly || isSaving} title={`${surfaceLabels[key as keyof typeof surfaces]}: ${labels[tooth?.surfaces?.[key] || 'healthy']}`} className={tooth?.surfaces?.[key] || 'healthy'} onClick={() => cycleSurface(key)}><b>{label}</b><small>{labels[tooth?.surfaces?.[key] || 'healthy']}</small></button>)}</div>
        <div className="tooth-history"><b>Seneste ændringer</b>{history.data?.length ? history.data.slice(0, 2).map(x => <span key={x.id}>{new Date(x.changedAt).toLocaleDateString('da-DK')} · {labels[x.previousStatus as ToothStatus]} → {labels[x.newStatus as ToothStatus]} · {x.changedBy}</span>) : <span>Ingen ændringer registreret endnu.</span>}</div>
      </div>
      {selectedFindings.length > 0 && <div className="selected-findings" aria-live="polite"><b>Forslag for {tooth?.notation}</b>{selectedFindings.map((f, i) => <p key={i}>{f.description}{f.surfaces.length > 0 && ` · ${f.surfaces.map(s => surfaceLabels[s]).join(', ')}`}{!f.status && ' · Kun tekst, ingen statusændring'}</p>)}</div>}
    </>}
  </section>;
}
function ToothButton({ tooth, selected, select, findings }: {
  tooth: Tooth; selected: number; select: (number: number) => void; findings: ToothFinding[];
}) {
  return <button aria-label={`Tand ${tooth.notation}, ${labels[tooth.status]}${findings.length ? ', forslag: ' + findings.map(f => f.description).join('; ') : ''}`} aria-pressed={selected === tooth.number} className={`tooth ${tooth.status} ${selected === tooth.number ? 'selected' : ''} ${findings.length ? 'draft-tooth' : ''}`} onClick={() => select(tooth.number)}>
    <span aria-hidden="true">♢</span><b>{tooth.notation}</b>
    <small className="tooth-surface-marks">{Object.entries(tooth.surfaces).filter(([, status]) => status !== 'healthy').map(([surface, status]) => <i key={surface} className={status} title={`${surfaceLabels[surface as keyof typeof surfaces]}: ${labels[status]}`}>{surfaces[surface as keyof typeof surfaces]}</i>)}</small>
  </button>;
}
