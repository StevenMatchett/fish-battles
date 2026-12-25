# Tiny production image: build every client, then run the single Node process (server.js).
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./
COPY site ./site
COPY fish-battles/server ./fish-battles/server
COPY fish-battles/shared ./fish-battles/shared
COPY thirty-one/server ./thirty-one/server
COPY thirty-one/shared ./thirty-one/shared
COPY reef-guardians/server ./reef-guardians/server
COPY reef-guardians/shared ./reef-guardians/shared
COPY reef-siege/server ./reef-siege/server
COPY reef-siege/shared ./reef-siege/shared
COPY hedgerow/server ./hedgerow/server
COPY hedgerow/shared ./hedgerow/shared
COPY --from=build /app/fish-battles/dist ./fish-battles/dist
COPY --from=build /app/thirty-one/dist ./thirty-one/dist
COPY --from=build /app/reef-guardians/dist ./reef-guardians/dist
COPY --from=build /app/reef-siege/dist ./reef-siege/dist
COPY --from=build /app/hedgerow/dist ./hedgerow/dist
RUN mkdir -p /app/data && chown node:node /app/data
EXPOSE 3000
USER node
CMD ["node", "server.js"]
