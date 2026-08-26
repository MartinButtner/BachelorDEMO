# 002: Service boundaries

## Context
Memo workflow, DSP, speech recognition, and clinical records have distinct ownership.

## Decision
Use Memo, Audio Processing, Transcription, and Journal services; no source-specific services.

## Consequences
Responsibilities remain testable and REST contracts are stable, while local orchestration remains intentionally simple.

## Alternatives considered
One service or event infrastructure would either mix concerns or add unnecessary prototype complexity.
