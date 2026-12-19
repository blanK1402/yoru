# Yoru

夜, night. An anime library at home: find a series, download its episodes to a PC, and watch them from any device on
the same network, also as an installable web app and an Android app.

- **Library** of the downloaded series, with covers, synopsis, genres, what to carry on with, and the episodes still
  to come for the ones on air.
- **Discover**: search, the top 10, the newest episodes and the weekly schedule, in your time zone.
- **Downloads** of episodes with sub, dub or both audio tracks, in the quality asked for: a queue that survives
  restarts, resumes broken segments, and has pause, retry and a speed limit (through `reanime-kit`).
- **Player** with every audio track and subtitle of the MKV, subtitles beside it, and an OpenSubtitles search that
  syncs the file to the episode (through [subs-kit](https://github.com/blanK1402/subs-kit) on the API and
  [player-kit](https://github.com/blanK1402/player-kit) on the web).
- **Accounts** with passwords and two roles: `admin` manages everything, `user` watches.

Stack: FastAPI, SQLAlchemy and Alembic on PostgreSQL; React, TypeScript and Vite; Flutter with media_kit.

## Requirements

- Python 3.14
- PostgreSQL (the `docker-compose.yml` here starts one, on port 5435)
- Node.js with pnpm, for the web app in `fe/`
- `ffmpeg` and `ffprobe` on the PATH (tracks and subtitle sync; the downloads bring their own FFmpeg with PyAV)
- Flutter, only to build the Android app in `mobile/`

## Setup

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env      # then fill it in
docker compose up -d db          # or point DB_HOST / DB_PORT at your own PostgreSQL
alembic upgrade head
```

The folders are rows of `app_settings`: `anime.dir` (the series, `C:\yoru\anime` after the first migration) and
`local_media.dir` (thumbnails, subtitles and work files, `C:\yoru\local`). Change them there.

## Run

```powershell
.\start.ps1           # API on 8101 and the web app on 5175, with the addresses for the phone
.\stop.ps1
```

Or by hand: `uvicorn app.main:app --host 0.0.0.0 --port 8101` and, in `fe/`, `pnpm install` then `pnpm dev`. The web
app proxies `/api` to the API. API documentation: <http://localhost:8101/docs>.

For a phone to install the web app it needs HTTPS: put a certificate made with mkcert in `fe/certs`
(`local-cert.pem`, `local-key.pem`) and `start.ps1 -Preview` serves the built app over HTTPS on 4174.

## Accounts

While there are no accounts, the sign-in screen creates the first administrator (`POST /api/v1/auth/setup`).
Every sign-in asks for the password; the API answers a token (a JWT) sent as `Authorization: Bearer <token>`.
Media files (episodes, posters, subtitles) need no token, because `<video>`, `<img>` and `<track>` cannot send it.

## Android app

```powershell
cd mobile
flutter build apk --release --target-platform android-arm64
```

The APK is in `mobile/build/app/outputs/flutter-apk/app-release.apk`. It asks for the API's address at sign-in
(`http://<pc>:8101`).

## Docs

- `docs/tablas.md` and `docs/diagrama-bd.md`: the tables and their diagram (Spanish).
