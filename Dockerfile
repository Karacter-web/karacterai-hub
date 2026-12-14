# Reproducible Node.js 22 environment for local development and CI checks.
# Vercel remains the deployment runtime; this file does not replace its Nitro preset.
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS development
ENV NODE_ENV=development
COPY --chown=node:node . .
USER node
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

FROM dependencies AS build
ENV NODE_ENV=production
COPY --chown=node:node . .
RUN npm run build
