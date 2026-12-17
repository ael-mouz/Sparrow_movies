FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace backend
COPY backend backend
RUN npm run build --workspace backend

FROM node:22-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace backend --omit=dev
COPY --from=build /app/backend/dist backend/dist
RUN mkdir -p backend/storage && chown node:node backend/storage
USER node
EXPOSE 3000
# passport-oauth2 still calls url.parse(); silence only that one deprecation (DEP0169)
CMD ["node", "--disable-warning=DEP0169", "backend/dist/index.js"]
