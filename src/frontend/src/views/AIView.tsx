import type { Patient } from '../models';
import { StatusExaminationView } from '../features/ai/StatusExaminationView';
import '../features/ai/memo.css';

// Changing patient unmounts the recorder and clears all unsaved findings.
export function AIView({ patient }: { patient: Patient }) {
  return <StatusExaminationView key={patient.id} patient={patient} />;
}
