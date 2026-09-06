import type { ToothPatch } from '../features/ai/statusExamination';
import type { AccessEvent, Appointment, JournalNote, JournalNoteInput, LedgerLine, MediaAsset, MediaCategory, Patient, PatientDetails, PatientProfile, ServiceCode, Tooth, ToothChange, TreatmentPlanItem } from '../models';

export const JOURNAL=import.meta.env.VITE_JOURNAL_URL||'http://localhost:8082';
export const MEMO=import.meta.env.VITE_MEMO_URL||'http://localhost:8080';
const headers=()=>({'X-Clinic-User':'Maria Kirk','X-Clinic-Role':'dentist'});
async function json<T>(url:string,init:RequestInit={}){const response=await fetch(url,{...init,headers:{...headers(),...(init.headers||{})}});if(!response.ok)throw new Error((await response.json().catch(()=>({error:'Ukendt fejl'}))).error||'Handlingen mislykkedes');return response.json() as Promise<T>}

export const api={
  approveExamination:(id:string,input:{draftId:string;note:JournalNoteInput;teeth:ToothPatch[]})=>json<JournalNote>(`${JOURNAL}/api/patients/${id}/status-examinations`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
  patients:()=>json<Patient[]>(`${JOURNAL}/api/patients`),
  patient:async(id:string):Promise<PatientDetails>=>{const [patients,profile]=await Promise.all([json<Patient[]>(`${JOURNAL}/api/patients`),json<PatientProfile>(`${JOURNAL}/api/patients/${id}/profile`)]);const patient=patients.find(x=>x.id===id);if(!patient)throw new Error('Patienten findes ikke');return{...patient,profile}},
  createPatient:(input:Record<string,string>)=>json<Patient>(`${JOURNAL}/api/patients`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
  updateProfile:(id:string,input:PatientProfile)=>json<PatientProfile>(`${JOURNAL}/api/patients/${id}/profile`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
  notes:(id:string)=>json<JournalNote[]>(`${JOURNAL}/api/patients/${id}/notes`),
  createNote:(id:string,input:JournalNoteInput)=>json<JournalNote>(`${JOURNAL}/api/patients/${id}/notes`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
  codes:()=>json<ServiceCode[]>(`${JOURNAL}/api/service-codes`),
  odontogram:(id:string)=>json<Tooth[]>(`${JOURNAL}/api/patients/${id}/odontogram`),
  updateTooth:(id:string,n:number,status:string,surfaces?:Tooth['surfaces'])=>json<Tooth>(`${JOURNAL}/api/patients/${id}/odontogram/${n}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({status,surfaces})}),
  toothHistory:(id:string,n:number)=>json<ToothChange[]>(`${JOURNAL}/api/patients/${id}/odontogram/${n}/history`),
  treatmentPlan:(id:string)=>json<TreatmentPlanItem[]>(`${JOURNAL}/api/patients/${id}/treatment-plan`),
  addPlanItem:(id:string,input:Omit<TreatmentPlanItem,'id'|'patientId'|'status'|'createdAt'>)=>json<TreatmentPlanItem>(`${JOURNAL}/api/patients/${id}/treatment-plan`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
  setPlanStatus:(id:string,status:string)=>json<TreatmentPlanItem>(`${JOURNAL}/api/treatment-plan/${id}/status`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})}),
  ledger:(id:string)=>json<LedgerLine[]>(`${JOURNAL}/api/patients/${id}/ledger`),
  appointments:(date:string)=>json<Appointment[]>(`${JOURNAL}/api/appointments?date=${date}`),
  createAppointment:(input:Omit<Appointment,'id'|'status'|'reminderStatus'>)=>json<Appointment>(`${JOURNAL}/api/appointments`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
  setAppointmentStatus:(id:string,status:string)=>json<Appointment>(`${JOURNAL}/api/appointments/${id}/status`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})}),
  accessLog:()=>json<AccessEvent[]>(`${JOURNAL}/api/access-log`),
  media:(id:string)=>json<MediaAsset[]>(`${JOURNAL}/api/patients/${id}/media`),
  upload:async(id:string,category:MediaCategory,file:File)=>{const body=new FormData();body.append('file',file);body.append('category',category);return json<MediaAsset>(`${JOURNAL}/api/patients/${id}/media`,{method:'POST',body})},
  memo:async(file:File,id:string,type:string)=>{const body=new FormData();body.append('audio',file);body.append('patientId',id);body.append('treatmentType',type);body.append('sourceType','Web');return json<any>(`${MEMO}/api/memos`,{method:'POST',body})},
  memoStatus:(id:string)=>json<any>(`${MEMO}/api/memos/${id}`),
  draft:(id:string)=>json<any>(`${JOURNAL}/api/journal-drafts/${id}`),
  approve:(id:string,fields:Record<string,string>)=>json(`${JOURNAL}/api/journal-drafts/${id}/approve`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields})})
};
