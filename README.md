# Hokie Trade

A marketplace made only for verified Virginia Tech students to buy, sell, and trade textbooks, course supplies, dorm gear, and peer services (like tutoring). Listings can be searched by course number, and the app has in-app messaging, ratings, and suggested safe on-campus meetup spots.

**Course:** CS 3704, Project 2 (Fall 2026)

## Team

### Project 2

| Name |
|---|
| Anvit Koppella |
| Tyson Jones |
| Clayton Kepperling |

### Project 1

Project 1 was built by The Bubble Guppies (Nathan Bezabeh, Nyla Eyob, Delina Gebrehiwot).

| Name | Email |
|---|---|
| Nathan Bezabeh | nathanb05@vt.edu |
| Nyla Eyob | nyla@vt.edu |
| Delina Gebrehiwot | delina@vt.edu |

## The Problem

VT students trade things with each other all the time, but they use general apps and group chats (Facebook Marketplace, GroupMe, Instagram) that never confirm the other person is a student and are not organized around classes. In our survey (12 responses), students rated trust in strangers on general marketplace apps at 2.25 out of 5 on average, and their biggest worry was getting scammed.

## What Hokie Trade Does

- Sign up with an `@vt.edu` email and a verification code
- Search listings by course number (for example, "CS 3704"), title, or description
- Filter listings by category (Textbook, Supplies, Dorm Gear, Service)
- Sort listings by price, low to high or high to low
- Create a listing as a seller
- View a listing and its verified seller
- Message the seller inside the app
- See a suggested safe place to meet on campus
- Rate the trade afterward

## Project Status

This is a **working prototype** built with React Native, Expo, and TypeScript. It runs on a real phone through Expo Go. Listings use **mock data** stored in memory, so nothing is saved, and messages are scripted.

Sign-in is real: the `backend/` folder has a small Python (Flask) API that emails a 6-digit code to the student's @vt.edu address and checks it. Codes expire after 10 minutes, allow 5 tries, work once, and a new one can be requested every 30 seconds ([ADR-0001](docs/design/ADR-0001-python-smtp-email-verification.md), [ADR-0004](docs/design/ADR-0004-verification-code-check-api.md)).

See the [open issues](../../issues) for known bugs and planned features.

## Documentation

- [Product requirements](docs/product/PRODUCT.md) – requirements, survey findings, and user stories
- [System design](docs/design/SYSTEM.md) – original planned architecture and data model (Next.js + Firebase; not what the prototype uses)
- [User stories](docs/requirements/) – US-001 search, US-002 email verification, US-003 VT email validation, US-004–006 search feedback, US-007 checking the verification code, US-008 price sorting
- [Architecture decisions](docs/design/) – ADR-0001 to ADR-0004
- [Research](docs/research/) – survey results and usability study

## How to Run It

### What you need

- [Node.js](https://nodejs.org) (LTS) and npm
- [Git](https://git-scm.com)
- The **Expo Go** app on your phone (App Store or Google Play)
- Your phone and computer on the **same Wi-Fi network**
- Python 3.12 (for the backend)
- An email account that can send over SMTP, such as a Gmail account with an [app password](https://support.google.com/accounts/answer/185833), or a testing inbox like Mailtrap

### 1. Start the backend

```bash
git clone https://github.com/akoppell2025F/Hokie_Trade
cd Hokie_Trade/backend
python3 -m venv .venv              # Windows: py -3.12 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt

export SMTP_HOST=smtp.gmail.com     # Windows PowerShell: $env:SMTP_HOST="smtp.gmail.com"
export SMTP_USERNAME=you@gmail.com
export SMTP_PASSWORD=your-app-password
python app.py
```

The API runs on port 8000. Check it by opening `http://localhost:8000/api/health`.

### 2. Point the app at the backend

Find your computer's Wi-Fi IP address (macOS: `ipconfig getifaddr en0`; Windows: `ipconfig`). Then create `frontend/.env.local` (it is git-ignored) with:

```
EXPO_PUBLIC_API_URL=http://<your-computer's-IP>:8000
```

On a phone, `localhost` means the phone itself, so the IP address is needed. For the web build (`npm run web`) you can use `http://localhost:8000`.

### 3. Start the app

```bash
cd Hokie_Trade/frontend
npm install
npx expo start
```

1. A QR code will show in your terminal.
2. **iPhone:** scan it with the Camera app. **Android:** open Expo Go and tap "Scan QR code."
3. The app opens in Expo Go.

### Try the main flow

1. Enter your `@vt.edu` email and tap **Send code**. Enter the 6-digit code from the email and tap **Verify**.
2. Type `CS 3704` in the search box.
3. Tap a category chip (for example, **Textbook**) and a sort option (for example, **Price: Low to High**). They work together with the search.
4. Open the textbook listing and tap **Contact Seller**. Pick a safe meetup spot and propose it.
5. Send a message, then tap **Trade complete** and leave a rating.
6. Back on the browse screen, tap **+ Sell an item** to post your own listing.

### Run the tests

```bash
# frontend (Jest)
cd frontend
npm test
npx tsc --noEmit

# backend (Ruff, mypy, pytest)
cd backend
pip install -r requirements.txt -r requirements-dev.txt
ruff check .
mypy .
pytest
```

No tests send real email or need the backend running.

### Troubleshooting

- **Phone cannot connect:** make sure your phone and computer are on the same Wi-Fi, and that your computer is not on a VPN.
- **"Can't reach Hokie Trade right now":** check that `python app.py` is running, that `EXPO_PUBLIC_API_URL` uses your computer's IP address (not `localhost`), and restart `npx expo start` after changing `.env.local`. Your firewall may also need to allow port 8000.
- **"We couldn't send the email right now":** the backend terminal shows the SMTP error. Usually the SMTP settings are wrong, or Gmail needs an app password instead of your normal password.
- **No email arrived:** check your spam folder, or wait 30 seconds and tap **Send a new code**.
- **Typing does not work in the Android emulator:** use a real phone with Expo Go instead.
- **A warning about `SafeAreaView` shows up:** it is only a deprecation notice and does not stop the app (tracked in the issues).

## Repository Layout

```
frontend/                 Expo / React Native app
  index.ts                Expo entry point
  app.json                Expo configuration
  assets/                 App icons and images
  src/App.tsx             All screens, mock data, and styles
  src/api/                Client for the verification API
  src/utils/              Search, category filter, price sorting, validation, listing-form, and meetup-spot helpers
  __tests__/              Jest unit and screen-interaction tests
backend/
  app.py                  Flask API: /api/send-code, /api/verify
  verification_store.py   Stores and checks codes (expiry, attempts, resend wait)
  email_verification.py   Sends the code by email over SMTP
  tests/                  pytest tests
docs/
  product/                Product requirements (PRODUCT.md)
  design/                 System design, implementation sketches, and ADRs
  requirements/           User stories
  research/               Survey results and usability study
course-tooling/           CS3704 course agent setup (not needed to run the app)
AGENTS.md                 Instructions for AI coding tools (.claude/CLAUDE.md points to it)
```

## AI Use

We used Claude and the course opencode agent template during this project. Details are in our final report.