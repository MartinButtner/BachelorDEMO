import { useEffect, useRef, useState } from 'react';
import { transcribe, type TranscriptionResponse } from './transcriptionApi';

const maxBytes = 10 * 1024 * 1024;
const allowedFile = /\.(wav|mp3|m4a|webm|ogg|mp4)$/i;
type RecordingState = 'idle' | 'requesting' | 'recording' | 'stopping';
const emptyJournal = { toothNumber: '', diagnosis: '', surface: '', treatment: '' };

export default function MemoCapture({ statusExamination = false, onResult, onClear, locked = false }: {
  statusExamination?: boolean; onResult?: (result: TranscriptionResponse) => void; onClear?: () => void; locked?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [recording, setRecording] = useState<RecordingState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [journal, setJournal] = useState(emptyJournal);
  const [journalError, setJournalError] = useState('');
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const busy = recording !== 'idle';

  useEffect(() => {
    if (!file) { setAudioUrl(''); return; }
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (recording !== 'recording') return;
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => () => {
    generation.current++;
    request.current?.abort();
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach(track => track.stop());
  }, []);

  function reset() {
    generation.current++;
    request.current?.abort();
    request.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach(track => track.stop());
    recorder.current = null;
    stream.current = null;
    setRecording('idle');
    setLoading(false);
    setSeconds(0);
    setFile(null);
    setText('');
    setJournal(emptyJournal);
    onClear?.();
    setJournalError('');
    setError('');
    if (input.current) input.current.value = '';
  }

  function selectFile(next: File) {
    setText('');
    setJournal(emptyJournal);
    onClear?.();
    setJournalError('');
    setError('');
    setFile(null);
    if (!allowedFile.test(next.name)) {
      setError('Vælg en WAV-, MP3-, M4A-, WebM-, OGG- eller MP4-lydfil.');
    } else if (next.size === 0 || next.size > maxBytes) {
      setError('Lydfilen skal indeholde lyd og må højst fylde 10 MB.');
    } else setFile(next);
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Din browser understøtter ikke optagelse. Upload en lydfil i stedet.');
      return;
    }
    reset();
    const version = generation.current;
    setRecording('requesting');
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Reset may have been clicked while the permission prompt was open.
      if (version !== generation.current) {
        microphone.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = microphone;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find(type => MediaRecorder.isTypeSupported(type));
      const activeRecorder = new MediaRecorder(microphone, mimeType ? { mimeType } : undefined);
      recorder.current = activeRecorder;
      const chunks: Blob[] = [];
      let total = 0;
      let failed = false;
      activeRecorder.ondataavailable = event => {
        if (version !== generation.current || failed) return;
        total += event.data.size;
        if (total > maxBytes) {
          failed = true;
          setError('Optagelsen oversteg 10 MB. Prøv en kortere optagelse.');
          if (activeRecorder.state === 'recording') activeRecorder.stop();
          microphone.getTracks().forEach(track => track.stop());
        } else if (event.data.size) chunks.push(event.data);
      };
      activeRecorder.onerror = () => {
        failed = true;
        microphone.getTracks().forEach(track => track.stop());
        if (version !== generation.current) return;
        setRecording('idle');
        setError('Optagelsen mislykkedes. Prøv igen eller upload en lydfil.');
      };
      activeRecorder.onstop = () => {
        microphone.getTracks().forEach(track => track.stop());
        if (version !== generation.current) return;
        setRecording('idle');
        if (failed) return;
        const type = activeRecorder.mimeType || chunks[0]?.type || 'audio/webm';
        const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        selectFile(new File(chunks, `optagelse.${extension}`, { type }));
      };
      activeRecorder.start(250);
      setRecording('recording');
    } catch (cause) {
      if (version !== generation.current) return;
      stream.current?.getTracks().forEach(track => track.stop());
      setRecording('idle');
      setError(cause instanceof DOMException && cause.name === 'NotAllowedError'
        ? 'Mikrofonadgang blev afvist. Tillad adgang i browseren, eller upload en lydfil.'
        : 'Mikrofonen kunne ikke startes. Kontrollér, at den er tilsluttet, eller upload en lydfil.');
    }
  }

  function stopRecording() {
    if (recorder.current?.state !== 'recording') return;
    setRecording('stopping');
    recorder.current.stop();
    stream.current?.getTracks().forEach(track => track.stop());
  }

  async function submit() {
    if (!file || loading || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    setText('');
    setJournal(emptyJournal);
    onClear?.();
    setJournalError('');
    const timeout = window.setTimeout(() => controller.abort('timeout'), 300_000);
    try {
      const result = await transcribe(file, controller.signal, statusExamination);
      if (request.current === controller) {
        setText(result.transcription);
        onResult?.(result);
        setJournal({
          toothNumber: result.journal?.toothNumber?.toString() ?? '',
          diagnosis: result.journal?.diagnosis ?? '',
          surface: result.journal?.surface ?? '',
          treatment: result.journal?.treatment ?? '',
        });
        setJournalError(result.journalError ?? '');
      }
    } catch (cause) {
      if (request.current !== controller) return;
      setError(controller.signal.aborted
        ? 'Transskriptionen tog for lang tid. Prøv igen.'
        : cause instanceof TypeError
          ? 'Ingen forbindelse til API’et. Kontrollér, at backend kører på localhost:8091.'
          : cause instanceof Error ? cause.message : 'Der opstod en fejl. Prøv igen.');
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }

  return (
    <section className="memo-capture">
      <header className="page-header">
        <div className="eyebrow"><span className="brand-mark" aria-hidden="true">m</span> BACHELORPROJEKT <span className="iteration">ITERATION 02</span></div>
        <h1>{statusExamination ? 'Indtal statusundersøgelse' : 'Memo til tekst'}<span>.</span></h1>
        <p>{statusExamination ? 'Optag, stop og tryk Transskriber. Felter og tandkort udfyldes som et forslag.' : 'Optag et lydmemo, og få tekst og et journalforslag.'}</p>
      </header>

      <div className="demo-note"><span className="status-dot" /> <div><strong>Lokal transskription · Dansk</strong><span>Din tale omsættes til tekst på denne computer. Brug kun syntetisk lyd uden patientdata.</span></div></div>

      <section className="card" aria-labelledby="audio-heading">
        <div className="section-heading"><span className="step">01</span><h2 id="audio-heading">Tilføj lyd</h2><span className="hint">Maks. 10 MB · 2 min.</span></div>
        <div className={`record-area ${recording === 'recording' ? 'is-recording' : ''}`}>
          <div className="sound-icon" aria-hidden="true">{[12, 22, 34, 18, 28, 40, 24, 14, 26].map((height, i) => <i key={i} style={{ height }} />)}</div>
          <p className="record-status" role="status">{recording === 'requesting' ? 'Venter på mikrofonadgang…' : recording === 'stopping' ? 'Gør optagelsen klar…' : recording === 'recording' ? `Optager · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Klar, når du er'}</p>
          <p className="record-help">{statusExamination ? 'Prøv: “Slimhinder uden anmærkninger. Tand plus seks har caries distalt. Tand seks minus mangler.”' : 'Prøv fx: “Tand 26 har caries distalt.”'}</p>
          <div className="record-buttons">
            <button className="primary" onClick={startRecording} disabled={busy || loading || locked}><span aria-hidden="true">●</span> Start optagelse</button>
            <button className="secondary" onClick={stopRecording} disabled={recording !== 'recording'}><span aria-hidden="true">■</span> Stop optagelse</button>
          </div>
        </div>
        <div className="divider"><span>eller vælg en fil</span></div>
        <div className="upload-row">
          <input ref={input} id="audio-file" type="file" accept=".wav,.mp3,.m4a,.webm,.ogg,.mp4" disabled={busy || loading || locked} onChange={event => { const next = event.target.files?.[0]; if (next) selectFile(next); event.target.value = ''; }} />
          <button className="secondary" onClick={() => input.current?.click()} disabled={busy || loading || locked}><span aria-hidden="true">↑</span> Upload lydfil</button>
          <span className="file-info">{file ? <><strong>{file.name}</strong> · {(file.size / 1024 / 1024).toFixed(2)} MB</> : 'WAV, MP3, M4A · også WebM, OGG og MP4'}</span>
        </div>
        {audioUrl && <audio className="audio-preview" aria-label="Afspil valgt lyd" controls src={audioUrl} />}
      </section>

      <div className="actions">
        <button className="primary transcribe" disabled={!file || busy || loading || locked} onClick={submit}>{loading ? <><span className="spinner" /> Transskriberer…</> : <>Transskriber <span aria-hidden="true">→</span></>}</button>
        <button className="reset" onClick={reset} disabled={locked}>Nulstil</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <section className="card result" aria-labelledby="text-heading" aria-busy={loading}>
        <div className="section-heading"><span className="step">02</span><h2 id="text-heading"><label htmlFor="transcription">Transskription</label></h2><span className="hint">Dit resultat</span></div>
        <textarea id="transcription" value={text} readOnly placeholder="Din transskription vises her…" />
        <div className="result-footer" role="status">{loading ? 'Lyden transskriberes, og journalforslaget dannes lokalt…' : text ? 'Færdig · Kontrollér teksten mod din optagelse.' : 'Tilføj lyd, og tryk på Transskriber.'}</div>
      </section>
      {text && statusExamination && journalError && <p className="error" role="alert">{journalError} Din transskription er bevaret.</p>}
      {text && !statusExamination && <section className="card journal" aria-labelledby="journal-heading">
        <div className="section-heading"><span className="step">03</span><h2 id="journal-heading">Journalforslag</h2><span className="hint">Kan redigeres</span></div>
        <p className="journal-help">Kontrollér og ret felterne. Tomme felter betyder, at oplysningen ikke blev fundet. Rettelser gemmes kun på denne side.</p>
        {journalError && <p className="error" role="alert">{journalError} Din transskription er bevaret.</p>}
        <div className="journal-fields">
          <label htmlFor="tooth-number">Tandnummer
            <input id="tooth-number" type="text" inputMode="numeric" maxLength={2} placeholder="Ikke angivet" value={journal.toothNumber} onChange={event => setJournal({ ...journal, toothNumber: event.target.value })} />
          </label>
          <label htmlFor="diagnosis">Diagnose
            <input id="diagnosis" placeholder="Ikke angivet" value={journal.diagnosis} onChange={event => setJournal({ ...journal, diagnosis: event.target.value })} />
          </label>
          <label htmlFor="surface">Flade
            <input id="surface" placeholder="Ikke angivet" value={journal.surface} onChange={event => setJournal({ ...journal, surface: event.target.value })} />
          </label>
          <label htmlFor="treatment">Behandling
            <input id="treatment" placeholder="Ikke angivet" value={journal.treatment} onChange={event => setJournal({ ...journal, treatment: event.target.value })} />
          </label>
        </div>
      </section>}
      <footer>Ét lydmemo. Én tekst. <span>Lyden gemmes ikke permanent.</span></footer>
    </section>
  );
}
