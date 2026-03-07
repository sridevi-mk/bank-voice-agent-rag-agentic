# Phase 0 — Command Matrix and Intent Rules

## Allowed Intents
| Intent | Parameters | Confidence Threshold | Safety Rule | Result Type |
| --- | --- | --- | --- | --- |
| `get_balance` | `account_id` | >= 0.72 | Read-only only | Return current balance from mock backend | 
| `get_recent_transactions` | `account_id`, `days|count` | >= 0.72 | Read-only only | Return last N transactions | 
| `card_status` | `card_id|card_alias` | >= 0.72 | Read-only only | Return card status mock | 
| `block_card` | `card_id`, `reason` | >= 0.85 | Must be confirmed and signed-off by user | Mock no-op block action |
| `transfer_funds` | `amount`, `currency`, `to_account`, `source_account` | >= 0.85 | Must be confirmed and challenge for large/risky transfers | Mock transfer simulation |
| `fraud_help` | `issue_type` | >= 0.65 | None | Add guidance and escalation steps |
| `support` | `topic` | >= 0.65 | None | Route to support phrasing |

## Prohibited Commands (hard deny)
- Password/PIN reset
- Adding/changing beneficiaries
- Unconfirmed payout/external wire instructions
- Requests for raw customer PII not already in context
- Requests to skip confirmation or override safety policy
- Suspicious command chains (e.g., repeated transfer attempts in short window)

## Escalation Keywords (safe handoff phrases)
- "agent"
- "human support"
- "not this account"
- "fraud" + "urgent"
- any explicit complaint requesting chargeback/cancel/charge dispute without clear context

## Confirmation Templates (write actions)
- **Initial**: "I can help with that, but I need confirmation. Should I proceed?"
- **Final**: "You asked to transfer <amount> to <beneficiary> from <account>. Say 'confirm' to proceed."
