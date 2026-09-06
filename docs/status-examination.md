# Indtalt statusundersøgelse

Dette er det primære lokale AI-flow i klinikken. Den separate `/ai-demo.html` har fortsat kun fire felter og ingen gemmefunktion. Se [arkitektur](architecture.md), [diagrammer](diagrams.md) og [lokal opsætning](local-ai.md).

Åbn `http://localhost:3000`, gå gennem demo-login, vælg en demopatient og **Journalføring AI**. Der kræves ingen `status`-queryparameter.
Den lokale Whisper/Ollama-service skal køre på **8091**, Ollama på **11434** og den eksisterende journalservice på **8082**.

1. Klik **Start optagelse**, indtal et syntetisk eksempel og klik **Stop optagelse**. Alternativt upload en lydfil.
2. Klik **Transskriber**. Efter behandling udfyldes statusfelter og tandfund. Der streames ikke tekst under selve optagelsen.
3. Se forslag på det eksisterende tandkort. Stiplet ramme viser en omtalt tand; farven viser en foreslået status. Små M/D/O/B/L-mærker viser registrerede flader. Klik på tanden for at læse forslaget.
4. Ret felter, tand, flader og markering efter behov. En uklar tandreference skal afklares manuelt eller fjernes fra listen. Tomme felter betyder **ikke oplyst**, ikke et normalt fund.
5. Klik **Godkend og journalfør statusundersøgelse**. Det gemmer notat og tandændringer samlet i den eksisterende journal. Ingen ydelse eller regning oprettes. Notatet vises under **Journal**, tandkortet under **Besøg**.

Nulstil eller en ny optagelse fjerner det aktuelle forslag. Patienten kan skiftes uden at forslag eller en forsinket transskription følger med til en anden patient. Et allerede godkendt notat fjernes ikke af Nulstil.

## Eksempel

> Statusundersøgelse. Patienten har ingen smerter. Slimhinder uden anmærkninger. Mundhygiejnen er god. Tand plus seks har caries distalt. Tand seks minus mangler. Plan: kompositfyldning på plus seks.

Forvent: symptomer, slimhinder, mundhygiejne og plan udfyldes; **+6** har forslag om distal caries, **6-** er markeret manglende. Andre statusfelter efterlades tomme. En planlagt fyldning ændrer ikke caries til en udført fyldning.

## Haderup

| Sig | Visning | Placering (patientens side) | Internt FDI-nummer |
|---|---|---|---|
| seks plus | 6+ | Overkæbe, højre | 16 |
| plus seks | +6 | Overkæbe, venstre | 26 |
| minus seks | -6 | Underkæbe, venstre | 36 |
| seks minus | 6- | Underkæbe, højre | 46 |

Fortegnets placering betyder noget. Sig derfor fx **plus seks**, ikke blot **tand seks**. FDI-referencer som `26` understøttes også og vises som Haderup. Denne version bruger det eksisterende tandkort med **32 permanente tænder**. Mælketænder understøttes ikke i statuskortet; uklare/ikke-understøttede referencer skal afklares manuelt.

Notation kontrolleret mod [ORIS' forklaring af Haderups tællemetode](https://oris.dk/tandsundhed-2/taellemetode-tandlaege/). Felterne er en enkel prototypeformular, ikke en udtømmende klinisk undersøgelsesstandard eller et fuldt parodontalt måleskema.

## Kode og dataflow

- `src/frontend/src/features/ai/MemoCapture.tsx`: eksisterende browseroptagelse/upload. Statusvisningen sender multipart-feltet `journalType=statusExamination` sammen med `file` til `POST /api/transcriptions`.
- `src/services/transcription-service/Controllers/TranscriptionsController.cs`: sender lyd gennem den eksisterende lokale Whisper-provider og derefter tekst til statusprovider. Hvis strukturering fejler, returneres stadig råtransskriptionen.
- `Services/OllamaStatusExamination.cs`: lokal Qwen3 via Ollama med et særskilt JSON-schema. Otte nullable tekstfelter og en liste af tandfund. Oplysninger må kun komme fra transskriptionen; tekstfelter kontrolleres som ordrette uddrag. Uverificerbare felter ryddes med en besked. Benægtede/usikre fund og planlagt behandling skal ikke blive en bekræftet statusændring.
- `Services/Haderup.cs`: deterministisk omsætning af fortegn/tal til eksisterende interne tandnumre. Tandreference skal kunne findes i fundets citerede tekst. Modellen får ikke lov til at gætte en kvadrant.
- `Contracts/StatusExamination.cs`: kontrakt for statusundersøgelse. Den oprindelige `DentalJournalEntry` og firefeltsdemo på `/ai-demo.html` fungerer fortsat.
- `src/frontend/src/features/ai/StatusExaminationView.tsx`: redigerbare felter, tandfund og godkendelse. `statusExamination.ts` håndterer Haderup-visning, flader, konflikter og oversættelse til eksisterende journalfelter.
- `src/frontend/src/features/odontogram/Odontogram.tsx`: samme eksisterende tanddiagram, nu også med et skrivebeskyttet forslag oven på gemte data. Tænder uden nye fund bevarer deres eksisterende demodata.
- `src/services/journal-service/StatusExaminationEndpoints.cs`: `POST /api/patients/{id}/status-examinations` gemmer godkendte journalfelter, tandændringer og ændringshistorik i én EF-transaktion, i eksisterende tabeller. Kun nævnte flader overskrives. Frontendens UUID (`draftId`) bruges som notat-id. Ved genforsøg efter afsluttet lagring returneres det eksisterende notat for samme patient; samme id hos en anden patient giver konflikt. Der oprettes ikke et legacy-udkast. Samtidige dubletkald har ikke særskilt konflikthåndtering.

Der kaldes ingen cloudtjeneste. Lydfiler bruges kun under transskription og slettes fra midlertidigt lager bagefter. Kun **godkendt** journaltekst og tandstatus gemmes i den allerede eksisterende journal. Den fulde råtransskription og lyd tilføjes ikke som bilag. Brug kun syntetiske data.

## Kørsel og test

Se også [lokal AI-opsætning](local-ai.md). Fra projektroden:

```sh
dotnet run --project src/services/transcription-service --launch-profile http
```

Hvis klinik og database allerede kører i Compose, kan frontend og journalservice genbygges med:

```sh
docker compose up -d --build --no-deps frontend journal-service
```

Ved en ny opsætning bruges startvejledningen i [README](../README.md). Ollama/Whisper kører fortsat lokalt ved siden af Docker.

Afgrænsede automatiske checks:

```sh
dotnet run --project tests/LocalMemo.Tests
dotnet run --project tests/LocalMemo.Tests -- --live-status
cd src/frontend
npm test
npm run build
```

Godkendelsen kan testes med `python3 tests/status_approval_smoke.py`, når Journal på 8082 og PostgreSQL i Compose kører. Testen opretter en syntetisk patient og rydder dens testdata op gennem Compose/psql. Se [den samlede testoversigt](local-ai.md#tests) for krav og øvrige checks.

`--live-status` kræver lokal Ollama med `qwen3:8b`. Det tester flere tænder, fire kvadranter, manglende oplysninger, benægtelser, planlagt behandling og uklare tandnumre. `tests/status_audio_smoke.py` bruger macOS-stemmen Sara og tester rigtig lyd gennem Whisper og Ollama.

Whisper kan høre ord eller fortegn forkert, og modellen kan placere oplysninger i et forkert felt. Kontrollen sammenligner mod transskriptionen, ikke mod selve lyden. Lyt til optagelsen og gennemgå derfor især tandreferencer før godkendelse. Redigering af et tandfunds tekst ændrer ikke automatisk markeringen; ret også status/flader, hvis fundet ændres.

Observeret under lydtest: Sara-stemmens “patienten har ingen smerter” blev fejlgenkendt af Whisper som bl.a. “patienten har inden smertere”. Symptomfeltet kan derfor enten blive ryddet, hvis modellen omskriver ordene, eller gengive Whispers fejl ordret. Slimhinder, mundhygiejne og +6/6- blev placeret korrekt. Dette er en kendt begrænsning i talegenkendelsen, ikke en garanti om korrekt klinisk betydning. Ret teksten efter at have lyttet til optagelsen. Standard-lydtesten kontrollerer integrationen og udskriver begrænsningen; `--strict-recognition` fejler også ved den kendte genkendelsesfejl.
