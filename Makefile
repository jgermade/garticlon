SHELL := /usr/bin/env bash
export PATH := $(HOME)/.cargo/bin:$(PATH)

CARGO_MANIFEST := backend/Cargo.toml
RUST_BIN := backend/target/release/trazo-server

.PHONY: help install i test up build clean

help:
	@echo "Trazo — Comandos disponibles:"
	@echo "  make install (o make i)  Instala dependencias de frontend (npm) y backend (cargo)"
	@echo "  make test                Ejecuta tests de Rust y verificación de tipos de TypeScript"
	@echo "  make up                  Levanta el entorno de desarrollo local (Rust + Vite)"
	@echo "  make build               Compila el frontend (dist/) y el binario release de Rust"
	@echo "  make clean               Limpia artefactos de compilación"

install:
	@echo "==> Instalando dependencias del frontend (TypeScript)..."
	npm ci || npm install
	@echo "==> Descargando crates del backend (Rust)..."
	cargo fetch --manifest-path $(CARGO_MANIFEST)

i: install

test:
	@echo "==> Ejecutando tests del backend (Rust)..."
	cargo test --manifest-path $(CARGO_MANIFEST)
	@echo "==> Verificando tipos del frontend (TypeScript)..."
	npm run lint

up:
	@echo "==> Iniciando Trazo en modo desarrollo local (http://localhost:3000)..."
	@if [ ! -f "$(RUST_BIN)" ]; then \
		echo "==> Compilando binario de Rust por primera vez..."; \
		cargo build --release --manifest-path $(CARGO_MANIFEST); \
	fi
	npm run dev

build:
	@echo "==> Compilando frontend TypeScript..."
	npm run build
	@echo "==> Compilando backend Rust (release)..."
	cargo build --release --manifest-path $(CARGO_MANIFEST)
	@echo "==> Build completada: dist/ y $(RUST_BIN)"

clean:
	rm -rf dist backend/target
