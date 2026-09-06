import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from './MemoCapture';
import { AIView } from '../../views/AIView';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
  URL.createObjectURL = vi.fn(() => 'blob:test-audio');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function upload() {
  const file = new File(['synthetic example'], 'example.wav', { type: 'audio/wav' });
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
  return file;
}

test('uploads multipart audio, displays API text, and clears the preview and result', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ text: 'Tand 26 har caries distalt.' })));
  render(<App />);
  expect((screen.getByRole('button', { name: 'Transskriber' }) as HTMLButtonElement).disabled).toBe(true);
  const file = upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  await screen.findByDisplayValue('Tand 26 har caries distalt.');
  const [url, options] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe('http://localhost:8091/api/transcriptions');
  expect(options?.method).toBe('POST');
  expect((options?.body as FormData).get('file')).toBe(file);
  fireEvent.click(screen.getByRole('button', { name: 'Nulstil' }));
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
  expect(document.querySelector('audio')).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-audio');
});

test('reset cancels a pending request and prevents a late response from reappearing', async () => {
  let resolve!: (response: Response) => void;
  vi.mocked(fetch).mockImplementation(() => new Promise(done => { resolve = done; }));
  render(<App />);
  upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  expect(screen.getByRole('button', { name: 'Transskriberer…' })).toBeTruthy();
  const signal = vi.mocked(fetch).mock.calls[0][1]?.signal;
  fireEvent.click(screen.getByRole('button', { name: 'Nulstil' }));
  expect(signal?.aborted).toBe(true);
  await act(async () => { resolve(new Response(JSON.stringify({ text: 'Stale response' }))); });
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
});

test('displays meaningful API errors and allows a retry', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ detail: 'Filen er for stor.' }), { status: 413 }));
  render(<App />);
  upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Filen er for stor.');
  expect((screen.getByRole('button', { name: 'Transskriber' }) as HTMLButtonElement).disabled).toBe(false);
});

test('reset while microphone permission is pending releases a late microphone stream', async () => {
  let resolve!: (stream: MediaStream) => void;
  const getUserMedia = vi.fn(() => new Promise<MediaStream>(done => { resolve = done; }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('MediaRecorder', vi.fn());
  const stop = vi.fn();
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Start optagelse' }));
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Nulstil' }));
  await act(async () => { resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream); });
  expect(stop).toHaveBeenCalledOnce();
  expect((screen.getByRole('button', { name: 'Start optagelse' }) as HTMLButtonElement).disabled).toBe(false);
  expect(document.querySelector('audio')).toBeNull();
});

test('shows the structured result, lets the user edit every field, and resets everything', async () => {
  const transcription = 'Tand 26 har caries distalt. Der anlægges en kompositfyldning.';
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
    transcription,
    journal: { toothNumber: 26, diagnosis: 'caries', surface: 'distal', treatment: 'kompositfyldning' },
    journalError: null,
  })));
  render(<App />);
  upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  await screen.findByDisplayValue(transcription);
  for (const [label, initial, edited] of [
    ['Tandnummer', '26', '27'], ['Diagnose', 'caries', 'fraktur'],
    ['Flade', 'distal', 'mesial'], ['Behandling', 'kompositfyldning', 'kontrol'],
  ]) {
    const field = screen.getByLabelText(label) as HTMLInputElement;
    expect(field.value).toBe(initial);
    fireEvent.change(field, { target: { value: edited } });
    expect(field.value).toBe(edited);
  }
  expect((screen.getByRole('textbox', { name: 'Transskription' }) as HTMLTextAreaElement).value).toBe(transcription);
  fireEvent.click(screen.getByRole('button', { name: 'Nulstil' }));
  expect(screen.queryByRole('heading', { name: 'Journalforslag' })).toBeNull();
});

test('keeps the transcript and allows manual input when Ollama fails', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
    transcription: 'Tand 26 har caries distalt.', journal: null,
    journalError: 'Kunne ikke forbinde til Ollama.',
  })));
  render(<App />);
  upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  await screen.findByDisplayValue('Tand 26 har caries distalt.');
  expect((await screen.findByRole('alert')).textContent).toContain('Kunne ikke forbinde til Ollama');
  const diagnosis = screen.getByLabelText('Diagnose') as HTMLInputElement;
  expect(diagnosis.value).toBe('');
  fireEvent.change(diagnosis, { target: { value: 'caries' } });
  expect(diagnosis.value).toBe('caries');
});

test('represents missing facts as empty editable fields without an error', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
    transcription: 'Der anlægges en kompositfyldning.',
    journal: { toothNumber: null, diagnosis: null, surface: null, treatment: 'kompositfyldning' },
    journalError: null,
  })));
  render(<App />);
  upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  await screen.findByDisplayValue('kompositfyldning');
  for (const label of ['Tandnummer', 'Diagnose', 'Flade'])
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe('');
  expect(screen.queryByRole('alert')).toBeNull();
});


test('switching patient clears the transcript and never shows a late result from the previous patient', async () => {
  let resolve!: (response: Response) => void;
  vi.mocked(fetch).mockImplementation(url => String(url).includes('/api/transcriptions') ? new Promise(done => { resolve = done; }) : Promise.resolve(new Response('[]')));
  const patient = { id: 'demo-1', displayName: 'Demo One', fakeIdentifier: 'DEMO-1' };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><AIView patient={patient} /></QueryClientProvider>);
  upload();
  fireEvent.click(screen.getByRole('button', { name: 'Transskriber' }));
  const signal = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/api/transcriptions'))?.[1]?.signal;
  view.rerender(<QueryClientProvider client={client}><AIView patient={{ ...patient, id: 'demo-2' }} /></QueryClientProvider>);
  expect(signal?.aborted).toBe(true);
  await act(async () => { resolve(new Response(JSON.stringify({
    transcription: 'Old patient result',
    journal: { toothNumber: 26, diagnosis: 'caries', surface: 'distal', treatment: null },
    journalError: null,
  }))); });
  expect((screen.getByRole('textbox', { name: 'Transskription' }) as HTMLTextAreaElement).value).toBe('');
  expect(screen.queryByRole('heading', { name: 'Journalforslag' })).toBeNull();
});
