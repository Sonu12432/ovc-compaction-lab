# OVC Compaction Lab - one Docker web service (engine + API + dashboard)

# ---------- 1. build the C++ engine ----------
FROM debian:bookworm-slim AS engine
RUN apt-get update \
 && apt-get install -y --no-install-recommends g++ make \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src/engine
COPY engine/ ./
RUN make clean && make CXXFLAGS="-O2 -std=c++17 -static-libstdc++ -static-libgcc" \
 && make test

# ---------- 2. build the React dashboard ----------
FROM node:20-bookworm-slim AS web
WORKDIR /src/web
COPY web/package*.json ./
RUN npm install --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ---------- 3. runtime ----------
FROM node:20-bookworm-slim
ENV NODE_ENV=production \
    PORT=10000 \
    ENGINE_PATH=/app/engine/build/ovc_engine \
    WEB_DIST=/app/web/dist \
    MAX_KEYS=1000000
WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY server/ ./server/
COPY --from=engine /src/engine/build/ovc_engine ./engine/build/ovc_engine
COPY --from=web /src/web/dist ./web/dist
USER node
EXPOSE 10000
CMD ["node", "server/index.js"]
