FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node client ./client
COPY --chown=node:node server ./server
COPY --chown=node:node shared ./shared
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV PORT=3000 DB_PATH=/app/data/game.sqlite
EXPOSE 3000
CMD ["node","server/src/index.js"]
