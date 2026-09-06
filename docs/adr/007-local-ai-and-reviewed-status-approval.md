# 007: Lokal AI og godkendt statusundersøgelse

## Status

Dokumenterer det implementerede primære flow. Supplerer ADR 001–006 uden at fjerne legacy-endpoints.

## Kontekst

Prototypen er udvidet fra mock-transskription til rigtig lokal talegenkendelse og et redigerbart journalforslag. Den oprindelige firefeltsdemo er bevaret, mens klinikkens AI-fane nu understøtter flere tandfund og en statusundersøgelse.

## Implementeret løsning

Frontend sender lyd direkte til `/api/transcriptions`. Transcription Service udfører FFmpeg/Whisper og kalder lokal Ollama/Qwen3. `journalType=statusExamination` vælger statuskontrakten; uden feltet vælges firefeltskontrakten.

Statusfelter og tandfund valideres før de returneres, med deterministisk omsætning af tandreferencer og kontrol mod transskriptionens tekst. Hvis strukturering fejler efter vellykket Whisper, returneres transskriptionen med en fejlbesked, og felterne kan udfyldes manuelt.

Forslaget holdes i frontend indtil review. Ved eksplicit godkendelse sender frontend journalfelter og tandændringer til Journal Services `/api/patients/{id}/status-examinations`. Journal validerer input og gemmer notat, tænder, ændringshistorik og adgangshændelse i én databasetransaktion. Der oprettes ingen regning eller legacy-udkast/-entry. Frontendens stabile `draftId` bliver notatets id og bruges ved genforsøg efter afsluttet lagring.

Lyd bruges midlertidigt under dekodning. Den fulde råtransskription og det ugodkendte forslag får ingen separat vedvarende serverkopi. Firefeltsdemoen har ingen gemmefunktion. Modellerne kører lokalt; der bruges ingen cloudtjeneste eller API-nøgle i dette AI-flow.

## Konsekvenser

Brugeren kan gennemgå flere tænder før samlet godkendelse, og allerede gemte flader uden nye patches bevares. Patientskift afmonterer AI-visningen, så ugemte forslag ikke følger med til en anden patient.

Til gengæld kan et ugemt forslag ikke genoptages efter genindlæsning. Transskriptionsrequesten er langvarig uden holdbar jobkø, og statusgodkendelsens dubletkontrol er ikke en fuld løsning på samtidige genforsøg. Lokal AI og legacy har fortsat forskellig orkestrering og lagring.

JSON- og tekstvalidering beviser ikke klinisk korrekthed. Whisper kan fejlgenkende fortegn eller benægtelser, og modellen kan placere tekst forkert. Review er derfor en del af brugerflowet.

## Alternativer og videre arbejde

At føre lokal Whisper gennem Memo-workflowet eller at samle strukturering i Journal er mulige senere ændringer. Ingen af dem er implementeret. Den aktuelle opdeling og dens afvejninger er vist i [arkitektur](../architecture.md) og [diagrammer](../diagrams.md).
