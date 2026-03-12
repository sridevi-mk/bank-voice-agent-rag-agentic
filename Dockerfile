FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY data ./data
COPY src ./src
COPY .env.example ./.env.example

RUN npm run build

FROM node:22-alpine

WORKDIR /app
RUN chown -R node:node /app
USER node

COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --chown=node:node .env.example ./.env.example

ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "const http=require('http'); const req=http.request({ hostname: '127.0.0.1', port: 3000, path: '/health', method: 'GET' }, (res) => process.exit(res.statusCode === 200 ? 0 : 1)); req.on('error', () => process.exit(1)); req.end();"

CMD ["node", "dist/index.js"]
