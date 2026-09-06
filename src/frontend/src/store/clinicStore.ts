import {create} from 'zustand';
import type {Section} from '../models';
type ClinicUI={patientId:string;selectedTooth:number;section:Section;notice:string;quickFlow:string;selectPatient:(id:string)=>void;selectTooth:(number:number)=>void;openSection:(section:Section)=>void;showNotice:(text:string)=>void;startQuickFlow:(flow:string)=>void};
export const useClinicStore=create<ClinicUI>(set=>({patientId:'p-001',selectedTooth:26,section:'workspace',notice:'',quickFlow:'',selectPatient:patientId=>set({patientId,section:'workspace',quickFlow:''}),selectTooth:selectedTooth=>set({selectedTooth}),openSection:section=>set({section}),showNotice:notice=>set({notice}),startQuickFlow:quickFlow=>set({quickFlow,section:'workspace'})}));
