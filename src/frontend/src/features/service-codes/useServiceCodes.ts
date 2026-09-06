import{useQuery}from'@tanstack/react-query';import{api}from'../../services/api';export const useServiceCodes=()=>useQuery({queryKey:['service-codes'],queryFn:api.codes,staleTime:30*60*1000});
