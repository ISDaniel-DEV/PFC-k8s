FROM node:22-bookworm-slim

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

RUN mkdir -p /app/uploads/publicaciones /app/uploads/portadas /app/followers \
    && chown -R node:node /app/uploads /app/followers

USER node
EXPOSE 3000
CMD ["node", "app.js"]
