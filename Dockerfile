FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run build \
  && ./node_modules/.bin/esbuild scripts/setup-admin.ts --bundle --platform=node --format=esm --outfile=.next/setup-admin.mjs \
  && ./node_modules/.bin/esbuild scripts/process-outbox.ts --bundle --platform=node --format=esm --outfile=.next/process-outbox.mjs \
  && ./node_modules/.bin/esbuild scripts/check-operations.ts --bundle --platform=node --format=esm --outfile=.next/check-operations.mjs \
  && ./node_modules/.bin/esbuild scripts/start-service.ts --bundle --platform=node --format=esm --outfile=.next/start-service.mjs \
  && ./node_modules/.bin/esbuild scripts/background-worker.ts --bundle --platform=node --format=cjs --outfile=.next/background-worker.cjs \
  && ./node_modules/.bin/esbuild scripts/backup-cloud.ts --bundle --platform=node --format=cjs --outfile=.next/backup-cloud.cjs \
  && ./node_modules/.bin/esbuild scripts/restore-backup.ts --bundle --platform=node --format=cjs --outfile=.next/restore-backup.cjs \
  && ./node_modules/.bin/esbuild scripts/backup-db.ts --bundle --platform=node --format=esm --outfile=.next/backup-db.mjs

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/data/catalog.json /app/data/site-content.json ./data/
COPY --from=build /app/.next/setup-admin.mjs /app/.next/process-outbox.mjs /app/.next/check-operations.mjs /app/.next/backup-db.mjs ./operations/
COPY --from=build /app/.next/start-service.mjs /app/.next/background-worker.cjs /app/.next/backup-cloud.cjs /app/.next/restore-backup.cjs ./operations/
RUN mkdir -p /app/storage /app/.next/cache && chown -R node:node /app/storage /app/.next/cache
USER node
EXPOSE 3000
VOLUME ["/app/storage"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "operations/start-service.mjs"]
