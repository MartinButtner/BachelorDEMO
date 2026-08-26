# 001: N-tier and service-oriented architecture

## Context
Speech processing and clinical documentation have different change rates and technology needs.

## Decision
Use React presentation, HTTP application services, and PostgreSQL/storage data tiers with four focused services.

## Consequences
Boundaries are clear and independently replaceable, with synchronous network calls and some prototype operational coupling.

## Alternatives considered
A modular monolith would be simpler, but would blur the Python DSP and provider boundaries required for the project evaluation.
