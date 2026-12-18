# Trazo

Juego web multijugador en tiempo real de dibujo y adivinanza al estilo Gartic, con backend en **Rust** (Axum + Tokio + WebSockets) y frontend en **TypeScript** (React + Vite + Tailwind CSS).

## Capturas de pantalla

### Lobby y salas en vivo
![Lobby de Trazo con selección de avatar y salas públicas](docs/screenshots/lobby.png)

### Partida multijugador en tiempo real
![Sala de juego multijugador con lienzo compartido, barra de herramientas, respuestas y chat](docs/screenshots/game-room.png)

### Pizarra libre
![Pizarra libre para practicar trazos e ideas de dibujo](docs/screenshots/practice.png)

## Instalación rápida (one-line setup)

Ejecuta el instalador interactivo para elegir **instalar, actualizar, reinstalar o desinstalar** mediante **binario**, **Docker** o **Helm**. Al instalar o actualizar también te preguntará por el **dominio** (opcional) para configurar el **certificado HTTPS/TLS automáticamente**:

- **Docker**: levanta un proxy **Caddy** con certificado Let's Encrypt automático en puertos `80/443`.
- **Helm**: activa `Ingress` + TLS con anotación de `cert-manager` (`ClusterIssuer` configurable) y timeouts para WebSockets.
- **Binario**: genera un `Caddyfile` listo para servir el dominio con HTTPS automático.

```bash
curl -fsSL https://raw.githubusercontent.com/<OWNER>/<REPO>/main/setup.sh | TRAZO_REPO=<OWNER>/<REPO> bash
```

También puedes ejecutarlo en local desde este repositorio:

```bash
./setup.sh
```

Si prefieres modo no interactivo, pasa las opciones directamente:

```bash
# Ejemplo: instalar con Docker y HTTPS automático para tu dominio
./setup.sh --action install --method docker --domain trazo.midominio.com --tls-email admin@midominio.com

# Ejemplo: instalar/actualizar con Helm + cert-manager
./setup.sh --action update --method helm --domain trazo.midominio.com --cluster-issuer letsencrypt-prod --namespace trazo

# Ejemplo: instalar solo en local sin dominio (HTTP en puerto 3000)
./setup.sh --action install --method binary --domain "" --port 3000

# Ejemplo: desinstalar
./setup.sh --action uninstall --method docker
```

## Desarrollo local con Makefile

Requisitos previos: **Node.js 20+** y **Rust (Cargo)**.

| Comando | Descripción |
| :--- | :--- |
| `make install` (o `make i`) | Instala dependencias del frontend (`npm`) y descarga crates de Rust (`cargo fetch`). |
| `make test` | Ejecuta los tests unitarios de Rust (`cargo test`) y la verificación de tipos TypeScript (`tsc --noEmit`). |
| `make up` | Levanta el entorno de desarrollo local (backend Rust en `:3001` + Vite proxy en `http://localhost:3000`). |
| `make build` | Compila el frontend (`dist/`) y el binario optimizado de Rust (`backend/target/release/trazo-server`). |
| `make clean` | Limpia `dist/` y `backend/target/`. |

## Arquitectura

- **Backend (`backend/`)**: Servidor autoritativo en Rust con `axum` y `tokio` que gestiona salas públicas/privadas, ciclos de turnos, pistas progresivas, detección de respuestas cercanas (Levenshtein + normalización de tildes) y sincronización de trazos en tiempo real por WebSocket (`/ws`).
- **Frontend (`src/`)**: Aplicación React + TypeScript con lienzo 2D de alta respuesta (pincel suavizado, borrador, bote de pintura flood-fill, formas geométricas, deshacer/rehacer y exportación PNG), salas en vivo, chat dual y pizarra libre.
- **Despliegue**: `Dockerfile` multi-stage y Helm chart completo en `charts/trazo/`.

## CI/CD con GitHub Actions

- **`.github/workflows/build.yml`**: Se ejecuta automáticamente en cada push o pull request hacia `main` (y como workflow reutilizable). Corre `cargo test`, `npm run lint`, compila frontend + backend Rust y empaqueta los artefactos (`trazo-linux-x86_64.tar.gz`, `trazo-helm-chart.tgz` y `SHA256SUMS.txt`).
- **`.github/workflows/release.yml`**: Ejecución manual desde la pestaña **Actions** de GitHub. Solicita el tipo de incremento semántico (`major`, `minor` o `patch`), invoca `build.yml`, actualiza versiones, crea el tag `vX.Y.Z` y publica la GitHub Release adjuntando todos los artefactos compilados.
