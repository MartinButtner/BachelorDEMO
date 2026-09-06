# 005: Lokal deployment med Compose og lokale AI-processer

## Status

Den oprindelige Compose-beslutning er bevaret for klinik og legacy-services. Lokal AI kræver yderligere processer på værtsmaskinen.

## Kontekst og oprindelig beslutning

Målet er en lokal bachelordemonstration. Dockerfiles og Docker Compose bruges til frontend, Memo, Audio Processing, Transcription, Journal og PostgreSQL. Kubernetes er ikke implementeret.

## Aktuel deployment

Klinikdata og legacy-backend kører i Compose. Det aktuelle AI-flow bruger normalt en lokal .NET Transcription-proces på 8091, FFmpeg og Whisper-model på værtsmaskinen samt Ollama på 11434. Compose-transskription er publiceret på 8081 og kan betjene legacy mock-endpointet uden modeller.

Transcription-containerens Dockerfile installerer ikke FFmpeg; Compose konfigurerer heller ikke Whisper-modelfil eller Ollama. `docker compose up --build` er derfor ikke en komplet opstart af det aktuelle AI-flow.

Frontend kan serveres af Vite eller Compose/Nginx på port 3000. Begge leverer browserkode, der kalder API'erne direkte. Nginx er ikke en API-gateway. Ved en ny database kan Journal startes først, fordi schemainitialiseringen ikke er koordineret med Memo.

## Konsekvenser og alternativer

Opsætningen gør det muligt at bruge lokale modeller sammen med den eksisterende klinik, men er en blanding af containere og lokale processer. Den er ikke et løfte om én-kommando-reproducerbar AI-drift eller adgang fra andre maskiner. En samlet modelklar containeropsætning er muligt videre arbejde. Kubernetes bør først overvejes ved konkrete drifts- og skaleringskrav.

Se [README](../../README.md) for startkommandoer og [lokal konfiguration](../local-ai.md#konfiguration).
