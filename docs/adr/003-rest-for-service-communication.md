# 003: REST communication

## Context
The prototype needs transparent synchronous interactions.

## Decision
Use JSON and multipart HTTP with correlation headers.

## Consequences
Easy local debugging and Swagger compatibility; retries and durable jobs remain future work.

## Alternatives considered
Kafka and RabbitMQ add operational cost without a demonstrated asynchronous requirement.
