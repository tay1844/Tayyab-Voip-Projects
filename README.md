# VoIPVault — IP Phone Document Management System

Centralized personal office document management platform for organizing, extracting, searching, and backing up 2025 and 2026 IP Phone records (Excel, Word, and PDF).

## Architecture (Firebase Spark Free Plan)
- **Authentication**: Firebase Authentication (Google Sign-In + optional Email/Password with email verification).
- **Cloud Search Index**: Cloud Firestore (`users`, `folders`, `documents`, `documents/{docId}/comments`), secured with owner-only rules in `firestore.rules`.
- **Original File Storage**: Local browser IndexedDB (`idb`) paired with portable full-collection `.zip` backup and restore (because Firebase Cloud Storage requires Blaze billing on new projects).
- **Client-Side Extraction**: SheetJS (`xlsx`), Mammoth (`mammoth`), and PDF.js (`pdfjs-dist`) run locally in the browser with zero paid AI APIs.

## Local Development
```bash
npm install
npm run dev
```

## Production Build & GitHub Pages
```bash
npm run lint
npm run build
npm run preview
```

Push to `main` and enable **Settings → Pages → GitHub Actions**. Remember to add `YOUR_USERNAME.github.io` under **Firebase Console → Authentication → Settings → Authorized domains**.
