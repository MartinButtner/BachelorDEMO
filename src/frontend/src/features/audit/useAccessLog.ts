import{useQuery}from'@tanstack/react-query';import{api}from'../../services/api';export const useAccessLog=()=>useQuery({queryKey:['access-log'],queryFn:api.accessLog,refetchInterval:30_000});
