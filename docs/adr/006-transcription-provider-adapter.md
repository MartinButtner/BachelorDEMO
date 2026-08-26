# 006: Transcription provider adapter

## Context
Vendor APIs must not leak into the workflow or clinical domain.

## Decision
Define a canonical `TranscriptionResult` and isolate the mock/real Omilon implementation behind `ITranscriptionProvider`.

## Consequences
The mock enables offline demos and a real adapter can be added without changing callers.

## Alternatives considered
Direct Omilon calls from Memo would create vendor coupling and make testing require credentials.
