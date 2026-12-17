# Liberi laolaltă

Împreună, liberi și în siguranță.

Pagină de prezentare în limba română pentru proiectul de rețea socială **Liberi laolaltă**. Conturile, postările și mesajele între membri nu sunt implementate; acest lucru este menționat explicit pe site.

Site static, fără dependențe externe, formulare, instrumente de analiză sau cookie-uri introduse de aplicație. Furnizorul de găzduire poate prelucra date tehnice de acces. Ilustrația SVG este inclusă în pagină.

## Previzualizare locală

Din acest director: `python -m http.server 8765 --bind 127.0.0.1`, apoi deschide `http://127.0.0.1:8765`.

## GitHub Pages

În Settings → Pages, alege Deploy from a branch, ramura `main`, directorul `/ (root)`. Fișierul `.nojekyll` permite servirea directă a fișierelor statice. Căile relative funcționează și sub `/liberi-laolalta/`.

## Fișiere

- `index.html`: conținut și ilustrație.
- `style.css`: aspect și adaptare pentru telefon.
- `script.js`: distribuirea sau copierea adresei paginii, numai la apăsarea butonului.
- `favicon.svg`: pictograma proiectului.

## Platforma (dezvoltare locală)

- `frontend/`: React + TypeScript (Vite). Pornire: `cd frontend && npm install && npm run dev` → http://127.0.0.1:5173
- `backend/`: FastAPI (Python). Pornire: `cd backend && python -m venv .venv && .venv\Scripts\pip install -r requirements.txt && .venv\Scripts\python -m uvicorn app.main:app --port 8000`
- Baza de date: MySQL 8.4 în Docker. Creează `.env` lângă `docker-compose.yml` cu `MYSQL_PASSWORD=` și `MYSQL_ROOT_PASSWORD=`, apoi `docker compose up -d`.
  În `backend/.env` pune `DATABASE_URL=mysql+pymysql://liberi:PAROLA@127.0.0.1:3306/liberi?charset=utf8mb4`. Fără această linie, backend-ul folosește SQLite (`backend/liberi.db`).
- Mutarea datelor dintr-o bază în alta: `python migrate_data.py --source sqlite:///liberi.db --target "mysql+pymysql://…"` (din `backend/`).
- Teste: `.venv\Scripts\python -m pytest` (SQLite). Pe MySQL: setează `TEST_DATABASE_URL` către o bază de test goală, de ex. `liberi_test`.
- Plăți: `PAYMENTS_MODE=simulare` în `backend/.env` pentru teste fără bani reali (dezactivat în producție) sau `STRIPE_SECRET_KEY=sk_test_…` pentru Stripe în modul de test.
- Teme: după ce modifici `frontend/src/themes.ts`, rulează `node scripts/sync-themes.mjs`.
- Apeluri și live (WebRTC): camera și microfonul merg doar pe https. Pentru telefonul din aceeași rețea: `npm run dev:lan` → https://IP-UL-PC:5173 (certificat local: acceptă avertismentul o dată) și adaugă adresa https în `CORS_ORIGINS`.
  Prin internet, între rețele mobile, e nevoie de un server TURN (de ex. coturn cu `use-auth-secret`): `TURN_URLS=turn:turn.exemplu.ro:3478` și `TURN_SECRET=…` în `backend/.env`.
  Live-ul trimite imaginea direct de la gazdă la fiecare spectator: potrivit pentru zeci de spectatori; pentru mii e nevoie de un server media (SFU, de ex. LiveKit).
- Video: postări și mesaje cu MP4, MOV sau WebM până la 50 MB; se redau în flux (adresă semnată, valabilă 15 minute).
