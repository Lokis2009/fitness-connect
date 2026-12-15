# Packages the already built API. Build it first: pnpm nx run api:build
# Then, from the repository root: docker build -f apps/api/Dockerfile -t fitness-connect-api .
FROM node:22-alpine

ENV NODE_OPTIONS=--enable-source-maps
WORKDIR /app

# Production dependencies only, from the lockfile that the Nx build generated next to main.js.
COPY dist/apps/api/package.json dist/apps/api/pnpm-lock.yaml ./
RUN corepack enable && pnpm install --prod --frozen-lockfile

COPY dist/apps/api ./
COPY apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# migrate.js reads the SQL files from here.
ENV MIGRATIONS_FOLDER=/app/migrations

USER node
EXPOSE 3000
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "main.js"]
