# syntax=docker/dockerfile:1

# web app
FROM node:22-alpine AS web-builder
WORKDIR /app/web
COPY web/package.json web/package-lock.json* ./
RUN npm install
COPY web/ ./
RUN npm run build

# server
FROM node:22-alpine AS server-builder
WORKDIR /app/server
COPY server/package.json server/package-lock.json* ./
RUN npm install
COPY server/ ./
RUN npm run build

# runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S postern && adduser -S postern -G postern

COPY server/package.json server/package-lock.json* ./server/
RUN cd server && npm install --omit=dev && npm cache clean --force

COPY --from=server-builder /app/server/dist ./server/dist
COPY --from=web-builder /app/web/dist ./web/dist

ENV PORT=3000
EXPOSE 3000
USER postern
WORKDIR /app/server

CMD ["node", "dist/main.js"]
