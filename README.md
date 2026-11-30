# VoiceLedger AI

A multilingual, voice-first AI business assistant for small Indian kirana shops.

## Run with Docker

Prerequisite: Docker Desktop installed and running.

Clone the repository:

    git clone https://github.com/Preetham-ng/-VoiceLedgerAI.git
    cd -VoiceLedgerAI

Start the application:

    docker compose up --build -d

Open http://localhost:3000

Backend health check: http://localhost:3000/api/health

Stop the application:

    docker compose down

## Technology

- React, TypeScript and Vite
- Python and FastAPI
- SQLite
- Docker Compose

## Features

- English, Hinglish, Hindi and Kannada voice commands
- Sales and inventory management
- Customer and Udhaar tracking
- Repayments and expenses
- Business dashboard and insights
- Preview and confirmation before saving

