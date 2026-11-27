# FuelMitra: API + website in one container.
# The SQLite database lives in /data — mount a persistent volume there.

# ---- 1. Build the website ----
FROM node:22-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --workspace web --include-workspace-root=false --no-audit --no-fund
COPY web/ web/
RUN npm run build -w web

# ---- 2. Runtime ----
FROM node:22-slim
ENV NODE_ENV=production \
    PORT=8080 \
    FUELMITRA_DB=/data/fuelmitra.db \
    TRUST_PROXY=1
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --workspace server --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/src server/src
COPY server/data server/data
COPY --from=web /app/web/dist web/dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--no-warnings", "server/src/index.js"]
