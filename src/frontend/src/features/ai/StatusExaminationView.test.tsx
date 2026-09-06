import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { StatusExaminationView } from './StatusExaminationView';
import { draftError, emptyExamination, journalNote, toothNumbers, toothPatches, toFdi, toHaderup, type StatusExamination } from './statusExamination';

const patient = { id: 'synthetic-patient', displayName: 'Syntetisk demo', fakeIdentifier: 'DEMO' };
const transcript = 'Slimhinder uden anmærkninger. Tand plus seks har caries distalt. Tand seks minus mangler.';
const makeExam = (): StatusExamination => ({ ...emptyExamination(), mucosa: 'Uden anmærkninger', findings: [
  { tooth: '+6', status: 'caries', surfaces: ['distal'], description: 'Caries distalt', source: 'Tand plus seks har caries distalt.' },
  { tooth: '6-', status: 'missing', surfaces: [], description: 'Tanden mangler', source: 'Tand seks minus mangler.' },
] });
const chart = toothNumbers.map(number => ({ number, notation: toHaderup(number), status: 'filling', surfaces: { mesial: 'filling' } }));
let approved: unknown[];
let exam: StatusExamination;
beforeEach(() => {
  approved = []; exam = makeExam();
  URL.createObjectURL = vi.fn(() => 'blob:audio'); URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
    if (url.includes('/api/transcriptions')) return new Response(JSON.stringify({ transcription: transcript, examination: exam, journal: null, journalError: null }));
    if (url.endsWith('/status-examinations')) { approved.push(JSON.parse(options?.body as string)); return new Response('{}'); }
    return new Response(JSON.stringify(url.endsWith('/odontogram') ? chart : []));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><StatusExaminationView patient={patient} /></QueryClientProvider>);
}
async function dictate() {
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['synthetic'], 'status.wav', { type: 'audio/wav' })] } });
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  await screen.findByLabelText('Slimhinder');
}
const tooth = (notation: string) => screen.getByRole('button', { name: new RegExp(`^Tand ${notation.replace(/[+]/g, '\\+')},`) });

test('dictation fills status fields and previews multiple Haderup teeth without saving', async () => {
  setup(); await dictate();
  expect((screen.getByLabelText('Slimhinder') as HTMLTextAreaElement).value).toBe('Uden anmærkninger');
  expect((screen.getByLabelText('Parodontal status') as HTMLTextAreaElement).value).toBe('');
  expect(tooth('+6').classList.contains('caries')).toBe(true);
  expect(tooth('+6').classList.contains('draft-tooth')).toBe(true);
  expect(tooth('6-').classList.contains('missing')).toBe(true);
  expect(tooth('6+').classList.contains('draft-tooth')).toBe(false);
  expect(tooth('+6').textContent).toContain('D');
  expect(tooth('+6').textContent).toContain('M'); // untouched saved surface survives the preview
  expect(approved).toHaveLength(0);
  const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/api/transcriptions'))!;
  expect((call[1]?.body as FormData).get('journalType')).toBe('statusExamination');
  fireEvent.click(tooth('+6'));
  expect(screen.getByText('Forslag for +6')).toBeTruthy();
  expect((screen.getByLabelText('Samlet status') as HTMLSelectElement).disabled).toBe(true);
});

test('correcting a tooth moves its preview, and reset removes the entire draft', async () => {
  setup(); await dictate();
  fireEvent.change(screen.getByLabelText('Tand 1'), { target: { value: '6+' } });
  expect(tooth('+6').classList.contains('draft-tooth')).toBe(false);
  expect(tooth('6+').classList.contains('draft-tooth')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Nulstil' }));
  expect(document.querySelector('.draft-tooth')).toBeNull();
  expect(screen.queryByLabelText('Slimhinder')).toBeNull();
  expect(approved).toHaveLength(0);
});

test('approval sends edited journal text and only mentioned surface patches in one request', async () => {
  setup(); await dictate();
  fireEvent.change(screen.getByLabelText('Plan / aftaler'), { target: { value: 'Kontrol efter aftale' } });
  fireEvent.click(screen.getByRole('button', { name: 'Godkend og journalfør statusundersøgelse' }));
  await screen.findByText(/Gemt. Du kan se notatet/);
  expect(approved).toHaveLength(1);
  const body = approved[0] as { note: ReturnType<typeof journalNote>; teeth: ReturnType<typeof toothPatches> };
  expect(body.note.objective).toContain('Tand +6 (Distal): Caries distalt');
  expect(body.note.plan).toBe('Kontrol efter aftale');
  expect(body.note.serviceCode).toBe('');
  expect(body.teeth).toEqual([{ number: 26, status: 'caries', surfaces: { distal: 'caries' } }, { number: 46, status: 'missing', surfaces: {} }]);
  expect(document.querySelector('.draft-tooth')).toBeNull();
});

test('an ambiguous tooth blocks approval until manually assigned', async () => {
  exam.findings[0].tooth = null;
  setup(); await dictate();
  fireEvent.click(screen.getByRole('button', { name: 'Godkend og journalfør statusundersøgelse' }));
  expect((await screen.findByRole('alert')).textContent).toContain('entydig Haderup-tand');
  expect(approved).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('Tand 1'), { target: { value: '+6' } });
  fireEvent.click(screen.getByRole('button', { name: 'Godkend og journalfør statusundersøgelse' }));
  await waitFor(() => expect(approved).toHaveLength(1));
});

test('text-only findings highlight the tooth without changing its existing status', async () => {
  exam.findings = [{ tooth: '+6', status: null, surfaces: [], description: 'Mistanke om caries', source: 'Mistanke om caries på +6.' }];
  setup(); await dictate();
  expect(tooth('+6').classList.contains('filling')).toBe(true);
  expect(tooth('+6').classList.contains('draft-tooth')).toBe(true);
  expect(toothPatches(exam.findings)).toEqual([]);
});

test('a failed approval can be retried with the same draft ID', async () => {
  setup(); await dictate();
  const original = vi.mocked(fetch).getMockImplementation()!;
  const bodies: {draftId: string}[] = [];
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    if (String(url).endsWith('/status-examinations')) {
      bodies.push(JSON.parse(options?.body as string));
      if (bodies.length === 1) throw new TypeError('Forbindelsen blev afbrudt');
    }
    return original(url, options);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Godkend og journalfør statusundersøgelse' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Godkend og journalfør statusundersøgelse' }));
  await screen.findByText(/Gemt. Du kan se notatet/);
  expect(bodies[0].draftId).toBe(bodies[1].draftId);
});

test('Haderup covers all 32 teeth and conflicting same-surface findings require correction', () => {
  for (const number of toothNumbers) expect(toFdi(toHaderup(number))).toBe(number);
  expect(toFdi('6')).toBeNull();
  expect(toFdi('+06')).toBeNull();
  exam.findings.push({ ...exam.findings[0], status: 'filling' });
  expect(draftError(exam)).toContain('Modstridende');
  exam.findings[2].surfaces = ['mesial'];
  expect(draftError(exam)).toBeNull();
  expect(toothPatches(exam.findings)[0].surfaces).toEqual({ distal: 'caries', mesial: 'filling' });
});
