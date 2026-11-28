# VerveChat — Backend & Full-Stack Deployment Guide

## 1. Implemented Features
- **Authentication & Sessions**: Registration (Full Name, Mobile Number, case-insensitive Unique Chat ID, Password + Confirm Password, no OTP), Login (verifies all three credentials), Argon2id password hashing, JWT Bearer access tokens (in-memory on client), rotating HttpOnly `SameSite=None; Secure; Partitioned` refresh cookies with reuse detection, device session listing & revocation, password change, and recovery code reset.
- **Friend Management**: Search by Unique Chat ID or Mobile Number (respecting `mobileDiscoverable`), send/accept/reject/cancel friend requests, friends list, remove friend, block/unblock users, rate limiting.
- **Real-Time Private & Group Chat (Socket.IO)**: Authenticated WebSocket rooms, live sending/receiving, typing indicators, online/offline presence & last seen, delivered/read receipts, cursor pagination, message editing, delete for me / delete for everyone, replies, emoji reactions, message forwarding.
- **Groups**: Create/edit groups, descriptions, multiple administrators (`OWNER`, `ADMIN`, `MEMBER`), granular group permissions (`onlyAdminsCanPost`, `onlyAdminsCanEdit`, `onlyAdminsCanInvite`), add/remove members, leave group.
- **Independent Media Service**: S3/MinIO-compatible upload via `@aws-sdk/client-s3` + presigned URLs (with confined local disk fallback in development), strict MIME allowlist (images, video, audio, voice, PDF, documents), file size enforcement, ownership checks, and authenticated download/deletion.
- **24-Hour Status System**: Text, image, and video statuses, automatic 24-hour expiry & background cleanup job, view counts & viewer list, status replies, privacy scopes.
- **Notifications**: Persistent notification records, real-time Socket.IO push, pluggable external push provider adapter (`none`, `webhook`, extendable to FCM HTTP v1 / APNs), first-launch non-blocking permission prompt (`Allow` / `Skip`).
- **Audio & Video Calling (WebRTC Signaling)**: Socket.IO call signaling (`call:invite`, `call:accept`, `call:reject`, `call:end`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`), `GET /api/calls/ice-config` for STUN/TURN configuration, call history persistence.
- **Capacitor Android Compatibility**: Configured in `capacitor.config.ts` with safe-area insets and Android scripts (`npm run cap:sync`).

## 2. Features Requiring External Services in Production
- **PostgreSQL 16**: Production relational database (`DATABASE_URL`). Schema and initial SQL migration are in `prisma/schema.prisma` and `prisma/migrations/20261127000000_init/migration.sql`.
- **S3-Compatible Object Storage (MinIO / AWS S3 / R2)**: Configure `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` for durable cloud media storage.
- **TURN Server (coturn)**: Included in `docker-compose.yml`. Required for reliable audio/video WebRTC media traversal across mobile carrier NATs and firewalls.
- **Redis 7 (Optional Horizontal Scaling)**: Configure `REDIS_URL` for multi-instance Socket.IO pub/sub scaling and shared rate limiting.
- **Mobile Push Delivery**: Configure `PUSH_PROVIDER` and a push gateway (e.g. FCM HTTP v1 / APNs / UnifiedPush) for background Android/iOS push wakeups.
- **End-to-End Encryption (E2EE) Note**: Transport is encrypted via HTTPS/WSS (TLS) and `User.identityPublicKey` + `Message.encryptedPayload` fields are provisioned in the schema, while full client-side Signal/Double-Ratchet key negotiation is not yet activated by default.

## 3. Environment Variables
See `.env.example` for all required variables (`DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN`, `S3_*`, `TURN_*`, `REDIS_URL`, `PUSH_*`).

## 4. Local Development Steps
```bash
npm install
npm run dev
# Opens Express API + Socket.IO + Vite React UI on http://0.0.0.0:3000
```

## 5. Production Deployment, HTTPS & Backups
```bash
cp .env.example .env
# Fill in strong random secrets for POSTGRES_PASSWORD, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, S3_*, TURN_CREDENTIAL
docker compose up -d --build
```
- **HTTPS**: Terminate TLS 1.3 in front of port `3000` using Nginx or Caddy with automatic Let's Encrypt certificates and WebSocket upgrade headers (`Upgrade` / `Connection: upgrade`) for `/socket.io`.
- **Health Check**: `GET /api/health` returns service, database mode, media backend, and push provider status.
- **Backup & Recovery**:
  - Backup PostgreSQL daily: `docker compose exec -T postgres pg_dump -U vervechat vervechat | gzip > backup-$(date +%F).sql.gz`
  - Restore: `gunzip -c backup-YYYY-MM-DD.sql.gz | docker compose exec -T postgres psql -U vervechat vervechat`
  - Replicate MinIO/S3 buckets using `mc mirror` or S3 versioning/cross-region replication.

## 6. REST API & Socket.IO Endpoints
- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/recover`, `POST /api/auth/change-password`, `GET /api/auth/me`, `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:sessionId`, `GET /api/auth/availability`
- `PATCH /api/users/me`, `PATCH /api/users/me/privacy`, `POST /api/users/me/push-token`
- `POST /api/friends/search`, `POST /api/friends/request`, `POST /api/friends/accept`, `POST /api/friends/reject`, `GET /api/friends/requests`, `GET /api/friends/list`, `DELETE /api/friends/:friendId`, `POST /api/friends/block`, `DELETE /api/friends/block/:userId`, `GET /api/friends/blocked`
- `GET /api/conversations`, `POST /api/conversations/direct`, `GET /api/conversations/:conversationId/messages`, `POST /api/conversations/:conversationId/read`
- `POST /api/messages`, `PATCH /api/messages/:messageId`, `DELETE /api/messages/:messageId?scope=me|everyone`, `POST /api/messages/:messageId/react`, `POST /api/messages/:messageId/forward`
- `POST /api/groups`, `GET /api/groups/:groupId`, `PATCH /api/groups/:groupId`, `POST /api/groups/:groupId/members`, `DELETE /api/groups/:groupId/members/:userId`, `PATCH /api/groups/:groupId/members/:userId/role`, `POST /api/groups/:groupId/leave`
- `POST /api/media/upload`, `GET /api/media/:fileId`, `DELETE /api/media/:fileId`
- `GET /api/status`, `POST /api/status`, `POST /api/status/:statusId/view`, `POST /api/status/:statusId/reply`, `DELETE /api/status/:statusId`
- `GET /api/calls/ice-config`, `GET /api/calls/history`, `POST /api/calls`, `PATCH /api/calls/:callId`, `DELETE /api/calls/:callId`
- `GET /api/notifications`, `POST /api/notifications/read`, `POST /api/notifications/:notificationId/read`
