import { isExamination, type StatusExamination } from './statusExamination';
const apiUrl = (import.meta.env.VITE_TRANSCRIPTION_URL || 'http://localhost:8091').replace(/\/$/, '');

export interface DentalJournalEntry {
  toothNumber: number | null;
  diagnosis: string | null;
  surface: string | null;
  treatment: string | null;
}

export interface TranscriptionResponse {
  transcription: string;
  journal: DentalJournalEntry | null;
  journalError: string | null;
  examination: StatusExamination | null;
}

export async function transcribe(file: File, signal: AbortSignal, statusExamination = false): Promise<TranscriptionResponse> {
  const body = new FormData();
  body.append('file', file);
  if (statusExamination) body.append('journalType', 'statusExamination');
  const response = await fetch(`${apiUrl}/api/transcriptions`, { method: 'POST', body, signal });
  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(result?.detail || result?.title || `Serveren svarede med fejl ${response.status}.`);
  }
  // Also accept the iteration 1 response during a backend restart/update.
  const transcription = result?.transcription ?? result?.text;
  if (typeof transcription !== 'string') throw new Error('Serveren returnerede et ugyldigt svar.');
  const journal = result?.journal;
  const validJournal = journal && typeof journal === 'object'
    && (journal.toothNumber === null || Number.isInteger(journal.toothNumber))
    && ['diagnosis', 'surface', 'treatment'].every(key => journal[key] === null || typeof journal[key] === 'string');
  return {
    transcription,
    examination: isExamination(result?.examination) ? result.examination : null,
    journal: validJournal ? journal : null,
    journalError: typeof result?.journalError === 'string' ? result.journalError
      : (statusExamination ? isExamination(result?.examination) : validJournal) ? null : 'Intet journalforslag blev returneret. Du kan udfylde felterne manuelt.',
  };
}
