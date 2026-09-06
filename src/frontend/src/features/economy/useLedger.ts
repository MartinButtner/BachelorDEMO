import{useQuery}from'@tanstack/react-query';import{api}from'../../services/api';export const useLedger=(patientId:string)=>useQuery({queryKey:['ledger',patientId],queryFn:()=>api.ledger(patientId)});
