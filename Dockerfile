# syntax=docker/dockerfile:1
# Multi-stage build: compile TypeScript with all dependencies, then ship only
# production dependencies plus the compiled output, views, static files and SQL.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# The compiled app resolves views, static files and SQL relative to the project root
# (see SRC_DIR in src/app.ts and DB_DIR in src/db/init.ts).
COPY src/views ./src/views
COPY src/public ./src/public
COPY db ./db
RUN mkdir -p src/public/uploads && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# Apply the schema and seed data (idempotent), then start the server.
CMD ["sh", "-c", "node dist/db/cli.js seed && node dist/server.js"]
