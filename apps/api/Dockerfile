FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci
COPY apps/api apps/api
COPY packages/shared packages/shared
COPY tsconfig.json ./
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
CMD ["sh", "apps/api/start.sh"]
