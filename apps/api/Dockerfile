FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
# The API uses tsx, TypeScript, ESLint and the preview compiler at runtime.
RUN npm ci --include=dev --no-audit --no-fund
COPY apps/api/src apps/api/src
COPY packages/shared/src packages/shared/src
COPY tsconfig.json ./
RUN npm run build -w apps/api

FROM base AS runtime
ENV NODE_ENV=production PORT=3001 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=build /app/node_modules ./node_modules
RUN ./node_modules/.bin/playwright install --with-deps --only-shell chromium \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir /app/.data && chown node:node /app/.data
# Include workspace-local dependencies such as the Prisma release CLI.
COPY --from=build /app/apps ./apps
COPY --from=build /app/packages ./packages
COPY --from=build /app/package.json /app/tsconfig.json ./
COPY apps/api/prisma apps/api/prisma
COPY apps/api/release.mjs apps/api/release.mjs
COPY --chmod=755 apps/api/start.sh apps/api/start.sh
USER node
EXPOSE 3001
CMD ["./apps/api/start.sh"]
