# Incident Response

## Ownership and escalation

- **Incident owner:** Not assigned. Assign an operations-capable role and an alternate before production launch.
- **Escalation channel and on-call contact:** Not configured.
- **Legal/privacy contact:** Not assigned.

The incident owner coordinates response, keeps the incident timeline, assigns actions, and approves recovery. Do not put credentials, customer records, or tracking tokens in incident tickets or chat.

## Response process

1. **Detect and record:** Open an incident record with a UTC start time, reporter, affected systems, severity, and request/correlation IDs. Preserve relevant logs and alerts with access restricted to responders.
2. **Triage:** Determine affected environments, data categories, accounts, and customer operations. Assess whether confidentiality, integrity, or availability is impacted. Escalate suspected customer-data exposure to the incident owner and legal/privacy contact.
3. **Contain:** Revoke or rotate suspected credentials and tokens; restrict affected network paths or endpoints; disable compromised accounts; and pause unsafe writes when needed. Preserve evidence and record each containment action.
4. **Eradicate and recover:** Remove the cause, deploy a verified fix, and restore only from a known-good backup when necessary. Recheck access controls, database health, order and inventory consistency, and background processing before resuming normal traffic.
5. **Communicate:** The incident owner coordinates internal updates. Customer, regulator, and partner notifications must be assessed with legal/privacy counsel against applicable obligations; do not make unsupported assurances or disclose secrets.
6. **Review:** Record root cause, impact, decisions, recovery evidence, and corrective actions. Track actions to completion and update the threat register and runbooks.

## Production launch blockers

- Assign the incident owner, alternate, escalation channel, and legal/privacy contact.
- Approve measurable recovery point and recovery time objectives.
- Exercise credential rotation and database restore procedures.
