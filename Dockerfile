# Stage 1: Build TypeScript frontend
FROM node:22-slim AS frontend-builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci || npm install
COPY index.html tsconfig.json vite.config.ts metadata.json ./
COPY src ./src
RUN npm run build

# Stage 2: Build Rust backend
FROM rust:1.85-slim-bookworm AS backend-builder
WORKDIR /app/backend
COPY backend/Cargo.toml backend/Cargo.lock* ./
COPY backend/src ./src
RUN cargo build --release

# Stage 3: Minimal production runtime
FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend-builder /app/backend/target/release/trazo-server /usr/local/bin/trazo-server
COPY --from=frontend-builder /app/dist /app/dist

ENV PORT=3000
ENV SERVE_STATIC=1
ENV STATIC_DIR=/app/dist

EXPOSE 3000
CMD ["/usr/local/bin/trazo-server"]
