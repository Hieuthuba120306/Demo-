FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY server/src ./server/src
COPY server/scripts ./server/scripts
COPY server/db ./server/db
COPY js ./js
COPY css ./css
COPY assets ./assets
COPY img ./img
COPY ["ASSET 3D optimized", "./ASSET 3D optimized"]
COPY vue-demo/src/model-map.js ./vue-demo/src/model-map.js
COPY *.html ./
# Admin image uploads are written here at runtime; compose mounts a volume on it.
RUN mkdir -p assets/img/uploads && chown node:node assets/img/uploads
USER node
EXPOSE 4180
CMD ["node", "server/scripts/docker-start.js"]
