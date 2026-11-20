FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY proxyHandler.mjs server.mjs package.json ./
EXPOSE 4173
CMD ["node", "server.mjs"]
