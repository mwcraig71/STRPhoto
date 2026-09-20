---
name: Resend recovery delivery
description: Requirement for delivering password-recovery messages to company email addresses.
---

Password-recovery delivery to company addresses requires a verified sending domain in Resend and a sender address on that domain. Do not fall back to sending credentials to a different personal address.

**Why:** Resend testing mode rejects recipients other than the provider account owner. Redirecting a temporary password to another address would weaken account recovery security.

**How to apply:** Before enabling recovery for company users, verify the company domain and configure the recovery sender to an address on it. Only update the stored password after the email provider accepts delivery.