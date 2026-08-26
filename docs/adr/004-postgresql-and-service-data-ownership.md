# 004: PostgreSQL and logical ownership

## Context
Clinical drafts and approvals need durable relational persistence.

## Decision
Use one PostgreSQL container with the Journal-owned `clinical` schema and keep cross-service access through APIs.

## Consequences
Simple Compose deployment with preserved ownership; separate database instances can be introduced later.

## Alternatives considered
A database per service is operationally heavier for this prototype.
