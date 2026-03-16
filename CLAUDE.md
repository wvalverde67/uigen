# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Initial setup (install deps + generate Prisma client + run migrations)
npm run setup

# Development server (with Turbopack)
npm run dev

# Build for production
npm run build

# Lint
npm lint

# Run all tests
npm test

# Run a single test file
npx vitest run src/components/chat/__tests__/ChatInterface.test.tsx

# Reset database
npm run db:reset

# Regenerate Prisma client after schema changes
npx prisma generate

# Create new migration
npx prisma migrate dev --name <migration-name>
```

## Environment

The app runs without an API key — `src/lib/provider.ts` returns a `MockLanguageModel` when `ANTHROPIC_API_KEY` is absent. With a key, it uses `claude-haiku-4-5`.

Set `JWT_SECRET` in `.env` for production; it falls back to `"development-secret-key"`.

## Architecture

### Request flow

1. User types a prompt → `ChatContext` (`src/lib/contexts/chat-context.tsx`) calls `POST /api/chat` via Vercel AI SDK's `useChat`.
2. The route (`src/app/api/chat/route.ts`) reconstructs a `VirtualFileSystem` from the serialized `files` payload, calls `streamText` with two tools, and streams the response back.
3. As tool calls arrive, `FileSystemContext.handleToolCall` (`src/lib/contexts/file-system-context.tsx`) applies them to the in-memory `VirtualFileSystem`.
4. `PreviewFrame` (`src/components/preview/PreviewFrame.tsx`) watches for FS changes, transforms files via `createImportMap` / `createPreviewHTML`, and injects the result into an `<iframe>` using blob URLs + an ES module import map.

### Virtual file system

`VirtualFileSystem` (`src/lib/file-system.ts`) is a pure in-memory tree — no files are ever written to disk. It serialises to/from a plain `Record<string, FileNode>` so it can be sent over HTTP and stored as JSON in the database.

### AI tools exposed to the model

- `str_replace_editor` — create/str_replace/insert operations on virtual files (built in `src/lib/tools/str-replace.ts`)
- `file_manager` — rename/delete operations (built in `src/lib/tools/file-manager.ts`)

### Preview pipeline

`src/lib/transform/jsx-transformer.ts` uses `@babel/standalone` to transpile JSX/TSX in the browser. It builds an ES module import map where:
- Local files → blob URLs
- Third-party packages → `https://esm.sh/<package>`
- Missing imports → placeholder stub modules
- The entry point is `/App.jsx` by default

### Auth

Custom JWT auth (`src/lib/auth.ts`) using `jose`. Sessions stored in an `httpOnly` cookie (`auth-token`, 7-day expiry). Middleware (`src/middleware.ts`) protects relevant routes. Passwords hashed with `bcrypt`.

### Database

Prisma + SQLite (`prisma/dev.db`). Two models:
- `User` — email/password accounts
- `Project` — stores `messages` (JSON array) and `data` (serialised VFS) as text columns; `userId` is optional to allow anonymous projects

The Prisma client is generated to `src/generated/prisma` (not the default location).

### State management

Two React contexts wrap the entire workspace:
- `FileSystemProvider` — owns the `VirtualFileSystem` instance and exposes CRUD + `handleToolCall`
- `ChatProvider` — owns `useChat` from AI SDK, passes the serialized FS as request body on every turn

### Testing

Vitest with jsdom + React Testing Library. Tests live alongside source in `__tests__/` directories.
