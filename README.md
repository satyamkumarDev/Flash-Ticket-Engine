# Flash Ticket Engine

<div align="center">

**A distributed, high-concurrency event ticketing and seat-reservation system**

NestJS · PostgreSQL · Redis · Apache Kafka · TypeORM · React · Docker · k6

</div>

## Overview

Flash Ticket Engine demonstrates how to handle flash-sale traffic where many users compete for the same seats. It combines application-level locks, database transactions, durable outbox events, Kafka consumers, and idempotency controls to prevent double bookings and recover abandoned reservations.

The repository includes:

- A React seat-map demo with JWT registration and login
- An inventory service for events and seat state
- A booking service for locks, payments, webhooks, and ticket history
- A payment worker for Kafka fulfillment and notifications
- PostgreSQL, Redis, Kafka, and Kafka UI infrastructure

---

## Architecture

```mermaid
flowchart LR
    UI[React Seat Map] --> INV[Inventory Service<br/>Port 3000]
    UI --> BOOK[Booking Service<br/>Port 3001]

    INV --> PG[(PostgreSQL)]
    INV --> REDIS[(Redis)]

    BOOK --> PG
    BOOK --> REDIS
    BOOK -->|Transactional outbox| PG
    BOOK -->|booking.confirmed| KAFKA[(Apache Kafka)]

    KAFKA --> WORKER[Payment Worker]
    WORKER --> PG
    WORKER --> MAIL[Email Preview or SMTP]
```

### Booking sequence

```mermaid
sequenceDiagram
    actor User
    participant UI as React UI
    participant Inventory as Inventory Service
    participant Booking as Booking Service
    participant PG as PostgreSQL
    participant Redis as Redis
    participant Outbox as Outbox Relay
    participant Kafka as Kafka
    participant Worker as Payment Worker

    User->>UI: Sign in
    UI->>Inventory: GET seats for event
    Inventory-->>UI: Available / locked / booked seats

    UI->>Booking: POST /bookings/lock
    Booking->>Redis: Set short-lived lock key
    Booking->>PG: Pessimistic seat lock in transaction
    PG-->>Booking: Pending booking
    Booking-->>UI: bookingId + lock expiry

    UI->>Booking: POST /payments/create-intent
    Booking-->>UI: Mock payment intent

    UI->>Booking: POST /payments/webhook
    Booking->>PG: Confirm booking + update seat + insert outbox
    PG-->>Booking: Transaction committed
    Booking-->>UI: CONFIRMED

    Outbox->>PG: SKIP LOCKED outbox batch
    Outbox->>Kafka: Publish booking.confirmed
    Kafka->>Worker: Deliver event
    Worker->>PG: Insert processed event / skip duplicate
    Worker->>Worker: Generate ticket and notification
```

## Features

### Authentication

- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/me`
- JWT bearer authentication
- Protected seat locks and booking history

### Browsing

- `GET /events`
- `GET /events/:id/seats`
- `GET /seats/event/:eventId`
- Natural seat order: `A1` through `A10`, followed by `B1` through `B10`

### Booking and payment

- `POST /bookings/lock`
- `POST /payments/create-intent`
- `POST /payments/webhook`
- `GET /bookings/my`
- `GET /notifications/my`

The UI includes a live seat grid, green available seats, yellow locked seats, dark booked seats, countdown timers, mock payment success/failure, and an in-app notification inbox.

---

## Tech Stack

- **Backend:** Node.js, TypeScript, NestJS (monorepo: `booking-service`, `inventory-service`, `payment-worker`), TypeORM
- **Database & Cache:** PostgreSQL 16, Redis 7 (`ioredis`)
- **Messaging:** Apache Kafka 3.8 (`kafkajs`), Kafka UI
- **Frontend:** React, TypeScript, Vite
- **DevOps & Testing:** Docker, Docker Compose, k6 Load Testing

---

## Key Distributed Systems Patterns

### 1. Multi-Layer Concurrency Control

**Goal: Zero double-bookings**

The system combines fast Redis lock checks with PostgreSQL pessimistic row locking (`SELECT ... FOR UPDATE`) inside ACID transactions. Only one user can claim a seat under a race condition.

### 2. Non-Blocking TTL Lock Reclamation

**Goal: Safe recovery of abandoned unpaid inventory**

A background `@Cron` worker scans expired `LOCKED` seats every 10 seconds using `FOR UPDATE SKIP LOCKED`. It safely releases expired locks without blocking active payment confirmations.

The `SKIP LOCKED` strategy is implemented; if a partial PostgreSQL index is added later, it can improve expired-seat scan performance.

### 3. Transactional Outbox Pattern

**Goal: Prevent PostgreSQL-to-Kafka dual-write loss**

The booking confirmation, seat state update, and `booking.confirmed` outbox event are persisted inside the same PostgreSQL transaction. An asynchronous relay publishes the event to Kafka and marks it processed only after successful delivery.

### 4. End-to-End Idempotency

- **Producer/Webhook Side:** The unique `idempotencyKey` on bookings makes duplicate payment callbacks return an already-confirmed result without repeating mutations.
- **Consumer Side:** Kafka event IDs are tracked in `processed_events`, using `ON CONFLICT DO NOTHING` or an equivalent insert guard to prevent duplicate ticket fulfillment during retries.

---

## Repository Layout

```text
apps/
  booking-service/       JWT auth, locks, payment, outbox relay
  inventory-service/     events, seat inventory, cleanup cron
  payment-worker/        Kafka consumer, ticket and notification processing
libs/
  common/                Shared entities and exports
flash-ticket-ui/         React seat-map demo
docker-compose.yml       PostgreSQL, Redis, Kafka infrastructure
```

---

## Prerequisites

- Node.js 24 or newer
- Docker Desktop
- npm
- Optional: k6 CLI

---

## Local Setup

### 1. Start infrastructure

```bash
docker-compose up -d
```

Kafka UI: <http://localhost:8080>

PostgreSQL:

- Host: `localhost`
- Port: `5435`
- Database: `ticket_engine`
- User: `admin`
- Password: `secretpassword`

Redis:

- Host: `localhost`
- Port: `6379`

### 2. Install dependencies

```bash
npm install
cd flash-ticket-ui
npm install
cd ..
```

### 3. Configure environment

Copy the example environment file:

```bash
cp .env.example .env
```

For the local demo, SMTP credentials are optional. Without SMTP configuration, the worker uses Ethereal test-email previews.

Optional Gmail SMTP settings:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-gmail-app-password
SMTP_FROM=your-email@gmail.com
```

Use a Gmail App Password. Never commit a real password or API key.

### 4. Start backend services

Start inventory service:

```bash
npx nest start inventory-service --watch
```

Start booking service:

```bash
npx nest start booking-service --watch
```

Start payment worker:

```bash
npx nest start payment-worker --watch
```

Service ports:

| Service | URL |
|---|---|
| Inventory | <http://localhost:3000> |
| Booking and payments | <http://localhost:3001> |
| React UI | <http://localhost:5173> |
| Kafka UI | <http://localhost:8080> |

### 5. Start the React UI

```bash
cd flash-ticket-ui
npm run dev
```

Open <http://localhost:5173>.

---

## Demo Walkthrough

1. Register or sign in.
2. Open the event seat map.
3. Select an available green seat.
4. Review the 5-minute lock countdown.
5. Complete the mock payment.
6. Watch the seat turn dark and the booking become confirmed.
7. Open the notification inbox or ticket section.
8. Open two browser tabs to compare seat contention.
9. Abandon a reservation and verify the cleanup cron releases it after expiry.

---

## Build and Test

```bash
npx nest build booking-service
npx nest build inventory-service
npx nest build payment-worker
```

Build the UI:

```bash
cd flash-ticket-ui
npm run build
```

Run repository tests:

```bash
npm test
npm run test:e2e
```

---

## Load Testing

Create a k6 script under `load-tests/flash-sale-load-test.js` before publishing benchmark claims. A useful scenario should:

- Mix authenticated and unauthenticated requests
- Compete for the same seat pool
- Validate HTTP success and conflict responses
- Assert that only one booking is confirmed per seat
- Record p50, p95, and p99 latency

Example execution:

```bash
k6 run load-tests/flash-sale-load-test.js
```

Capture benchmark results here only after a real run:

| Metric | Result |
|---|---|
| Virtual users | Not recorded yet |
| Double bookings | Not recorded yet |
| Unhandled 5xx errors | Not recorded yet |
| p95 latency | Not recorded yet |

---

## Resume Highlights

- Architected a high-concurrency seat-booking engine with Redis distributed locks and PostgreSQL pessimistic locking to prevent duplicate seat reservations.
- Eliminated PostgreSQL-to-Kafka dual-write loss with a transactional outbox and `FOR UPDATE SKIP LOCKED` relay.
- Built a TTL lock-cleanup worker that expires abandoned holds and pending bookings every 10 seconds.
- Implemented payment and Kafka-consumer idempotency using unique database constraints and processed-event records.
- Developed a React and TypeScript seat map with JWT authentication, countdown checkout, confirmations, and a notification inbox.

---

## Security Notes

- Never commit `.env`, Gmail passwords, JWT secrets, or API keys.
- Use a Gmail App Password rather than the account password.
- Add real Razorpay or Stripe signature verification before production webhook deployment.
- Replace mock payment success/failure controls with gateway-hosted checkout in production.
- Replace development secrets and `synchronize: true` with environment configuration and migrations.

---

## License

MIT
