FROM node:24-slim

# 国内构建时默认走 npmmirror，避免 registry.npmjs.org 超时；如需官方源可覆盖：
#   docker compose build --build-arg NPM_REGISTRY=https://registry.npmjs.org
ARG NPM_REGISTRY=https://registry.npmmirror.com

WORKDIR /app
ENV NODE_ENV=production \
    TZ=Asia/Shanghai \
    PORT=3000 \
    DB_PATH=./data/app.db \
    UPLOAD_DIR=./uploads \
    SEED_ON_EMPTY=true

COPY server/package.json server/package-lock.json ./
RUN npm config set registry "$NPM_REGISTRY" \
 && npm ci --omit=dev --no-audit --no-fund

COPY server/ ./

EXPOSE 3000
CMD ["node", "--no-warnings", "src/server.js"]
