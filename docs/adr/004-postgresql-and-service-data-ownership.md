# 004: PostgreSQL og logisk dataejerskab

## Status

Opdateret til både Memo-persistens og godkendelse af den lokale statusundersøgelse.

## Kontekst og beslutning

Brug én fysisk PostgreSQL-database `dental` med to logiske schemas: Memo ejer `memo`, og Journal ejer `clinical`. Kommunikation mellem services sker gennem API'er, ikke direkte læsning af hinandens tabeller. Compose bruger dog samme databasebruger, så ejerskabet håndhæves ikke med adskilte databaseprivilegier.

## Aktuel lagring

- Memo gemmer status, lydstier og id-referencer i `memo.Memos`; original og behandlet lyd gemmes gennem `IAudioStorage` i `audio-data`.
- Journal ejer patienter, profiler, journalnotater, tænder, historik, adgangshændelser, medier, aftaler, planer, økonomidata og legacy-udkast/-entries i `clinical`. Mediefiler ligger i `journal-media`.
- Legacy-udkast gemmer fuld transskription og `FieldsJson`; godkendte legacy-entries gemmer `ValuesJson`. Der findes ingen separat tabel for individuelle draft-felter.
- Det lokale AI-forslag og råtransskriptionen er midlertidig frontendtilstand. Statusgodkendelse gemmer notat, tandændringer og log i eksisterende tabeller med én EF-transaktion. Firefeltsdemoen gemmer ikke data.

## Initialisering og konsekvenser

Memo opretter schema/tabel med SQL. Journal bruger `EnsureCreatedAsync` og supplerende SQL/bootstrap. Der er ingen koordineret migrationsproces eller opstartskoordinering mellem de to schemaejere på en tom fælles database. Journal kan startes først ved en ny lokal opsætning; dette erstatter ikke en egentlig migrationsløsning.

Separate databaseservere vil kunne indføres senere, men er ikke valgt til den lokale prototype. Permanente lydfiler i legacy-flowet har ingen automatisk retention- eller sletteproces. Se [arkitekturens lagringstabel](../architecture.md#dataejerskab-og-lagring).
