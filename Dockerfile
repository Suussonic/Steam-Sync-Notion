# Self-hosting image of Steam Sync Notion. See docs/HOSTING.md.
#
#   docker build -t steam-sync-notion .
#   docker run --env-file .env -p 3000:3000 -v steam-sync-data:/app/.data steam-sync-notion
#
# NEXT_PUBLIC_* values are written into the application when it is built: pass them as build arguments
# (docker build --build-arg NEXT_PUBLIC_APP_URL=https://steam.example.com ...) and rebuild to change them.
# Secrets (STEAM_API_KEY, SESSION_SECRET, NOTION_*) are only read when the container runs.

FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_OPERATOR_NAME=
ARG NEXT_PUBLIC_CONTACT_EMAIL=
ARG NEXT_PUBLIC_DATA_REGION=
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_OPERATOR_NAME=$NEXT_PUBLIC_OPERATOR_NAME \
    NEXT_PUBLIC_CONTACT_EMAIL=$NEXT_PUBLIC_CONTACT_EMAIL \
    NEXT_PUBLIC_DATA_REGION=$NEXT_PUBLIC_DATA_REGION \
    BUILD_STANDALONE=true \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The build only needs placeholders: the real secrets are given to the running container
RUN SESSION_SECRET=build-only-placeholder-secret-0000000000 STEAM_API_KEY=build-only npm run build

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app \
    && mkdir -p /app/.data /app/logs \
    && chown -R app:app /app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
# Synchronisation links, scheduled syncs and quota counters live here when no shared KV store is configured
VOLUME ["/app/.data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
