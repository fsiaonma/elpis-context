# ADR 001: Payment timeout window

We cancel unpaid orders after **15 minutes** to release inventory reservations.

Rationale: hold stock only while the customer is actively checking out.