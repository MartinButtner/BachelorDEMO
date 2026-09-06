# Arkitekturbeslutninger

De første seks ADR'er beskriver udgangspunktet for legacy memo-flowet. Deres status er suppleret, så historiske beslutninger ikke læses som en beskrivelse af hele det aktuelle AI-flow. ADR 007 dokumenterer den allerede implementerede lokale AI-vej; den indebærer ingen ny kodeændring.

| ADR | Emne | Aktuel status |
| --- | --- | --- |
| [001](001-n-tier-and-service-oriented-architecture.md) | Lagdeling og serviceorientering | Fortsat systemramme; det primære flow bruger færre services |
| [002](002-service-boundaries.md) | Serviceansvar | Oprindelige grænser suppleret af direkte AI-flow |
| [003](003-rest-for-service-communication.md) | HTTP-kommunikation | Fortsat gældende; forskellige request- og korrelationsmønstre |
| [004](004-postgresql-and-service-data-ownership.md) | PostgreSQL og dataejerskab | To logiske schemas; ny statusgodkendelse i eksisterende tabeller |
| [005](005-docker-compose-over-kubernetes.md) | Lokal deployment | Compose til klinik/legacy, lokale processer til AI |
| [006](006-transcription-provider-adapter.md) | Provider-grænser | Legacy mock-kontrakt og separat Whisper-kontrakt |
| [007](007-local-ai-and-reviewed-status-approval.md) | Lokal AI og godkendt status | Beskriver den aktuelle primære brugerrejse |

Se [arkitektur](../architecture.md) og [diagrammer](../diagrams.md) for den samlede implementering. Mulige fremtidige ændringer er markeret særskilt fra implementerede egenskaber.
