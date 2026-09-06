import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Patient } from '../../models';
import { api } from '../../services/api';
import { Odontogram } from '../odontogram/Odontogram';
import MemoCapture from './MemoCapture';
import { draftError, emptyExamination, examinationFields, journalNote, statusLabels, surfaceLabels, toothNumbers, toothPatches, toHaderup, type StatusExamination, type ToothFinding } from './statusExamination';

export function StatusExaminationView({ patient }: { patient: Patient }) {
  const client = useQueryClient();
  const [exam, setExam] = useState<StatusExamination | null>(null);
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  function clear() { setExam(null); setSaved(false); setError(''); setDraftId(crypto.randomUUID()); }
  function changeFinding(index: number, value: Partial<ToothFinding>) {
    setExam(current => current && ({ ...current, findings: current.findings.map((f, i) => i === index ? { ...f, ...value } : f) }));
  }
  async function approve() {
    if (!exam || saving || saved) return;
    const validation = draftError(exam);
    if (validation) { setError(validation); return; }
    setSaving(true); setError('');
    try {
      await api.approveExamination(patient.id, { draftId, note: journalNote(exam), teeth: toothPatches(exam.findings) });
      setSaved(true);
      await Promise.all(['odontogram', 'journal-notes', 'tooth-history', 'access-log'].map(key => client.invalidateQueries({ queryKey: [key] })));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Kunne ikke gemme. Prøv igen.'); }
    finally { setSaving(false); }
  }
  const hasContent = exam && (Object.keys(examinationFields).some(key => exam[key as keyof typeof examinationFields]?.trim()) || exam.findings.length > 0);
  return <div className="status-examination">
    <MemoCapture statusExamination locked={saving} onClear={clear} onResult={result => { setExam(result.examination ?? emptyExamination()); setDraftId(crypto.randomUUID()); }} />
    <Odontogram patientId={patient.id} draftFindings={saved ? [] : exam?.findings ?? []} readOnly />
    {exam && <section className="panel examination-form" aria-label="Statusundersøgelse">
      <div className="panel-head"><div><h2>Statusundersøgelse · {patient.displayName}</h2><p>{saved ? 'Godkendt og gemt i journal og tandkort.' : 'Redigerbart forslag. Kun omtalte oplysninger udfyldes.'}</p></div></div>
      {exam.warnings?.length ? <p role="status" className="finding-warning">{exam.warnings.join(' ')}</p> : null}
      <fieldset disabled={saving || saved}>
        <div className="examination-fields">{Object.entries(examinationFields).map(([key, label]) => <label key={key}>{label}<textarea placeholder="Ikke oplyst" value={exam[key as keyof typeof examinationFields] ?? ''} onChange={e => setExam({ ...exam, [key]: e.target.value })} /></label>)}</div>
        <h3>Tandfund · Haderup</h3>
        <p>Vælg tand og flader. En tom markering bevarer fundet som tekst, fx ved mistanke eller en planlagt behandling.</p>
        <div className="finding-list">{exam.findings.map((finding, index) => <div className="finding-row" key={index}>
          <div className="finding-controls">
            <label>Tand {index + 1}<select value={finding.tooth ?? ''} onChange={e => changeFinding(index, { tooth: e.target.value || null, warning: null })}><option value="">Vælg tand…</option>{toothNumbers.map(number => <option key={number} value={toHaderup(number)}>{toHaderup(number)}</option>)}</select></label>
            <label>Markering {index + 1}<select value={finding.status ?? ''} onChange={e => changeFinding(index, { status: (e.target.value || null) as ToothFinding['status'] })}><option value="">Kun tekst / ingen statusændring</option>{Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <button type="button" onClick={() => setExam({ ...exam, findings: exam.findings.filter((_, i) => i !== index) })}>Fjern fund {index + 1}</button>
          </div>
          <label>Fund {index + 1}<textarea value={finding.description} onChange={e => changeFinding(index, { description: e.target.value })} /></label>
          <div className="finding-surfaces">{Object.entries(surfaceLabels).map(([surface, label]) => <label key={surface}><input type="checkbox" checked={finding.surfaces.includes(surface as keyof typeof surfaceLabels)} onChange={e => changeFinding(index, { surfaces: e.target.checked ? [...finding.surfaces, surface as keyof typeof surfaceLabels] : finding.surfaces.filter(s => s !== surface) })} />{label}</label>)}</div>
          {finding.source && <blockquote>Fra optagelsen: “{finding.source}”</blockquote>}
          {finding.warning && <p className="finding-warning">{finding.warning}</p>}
        </div>)}</div>
        <button type="button" onClick={() => setExam({ ...exam, findings: [...exam.findings, { tooth: null, surfaces: [], status: null, description: '', source: '' }] })}>Tilføj tandfund</button>
      </fieldset>
      {!saved && <p>Gennemgå forslagene. Godkendelse gemmer journalteksten og de markerede ændringer samlet. Der tilføjes ingen ydelse eller regning.</p>}
      {error && <p role="alert" className="examination-error">{error}</p>}
      {saved ? <p role="status" className="examination-success">Gemt. Du kan se notatet under Journal og markeringerne under Besøg.</p> : <button className="approve-examination" disabled={saving || !hasContent} onClick={approve}>{saving ? 'Gemmer…' : 'Godkend og journalfør statusundersøgelse'}</button>}
    </section>}
  </div>;
}
