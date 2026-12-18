#!/usr/bin/env bash
set -euo pipefail

# Trazo — Script interactivo de instalación, actualización, reinstalación y desinstalación
# Soporta: binario nativo, Docker (con HTTPS automático vía Caddy) y Helm (Kubernetes + cert-manager).

REPO="${TRAZO_REPO:-owner/trazo}"
VERSION="${TRAZO_VERSION:-latest}"
PORT="${TRAZO_PORT:-3000}"
DOMAIN="${TRAZO_DOMAIN:-}"
TLS_EMAIL="${TRAZO_TLS_EMAIL:-}"
CLUSTER_ISSUER="${TRAZO_CLUSTER_ISSUER:-letsencrypt-prod}"
NAMESPACE="${TRAZO_NAMESPACE:-trazo}"
RELEASE_NAME="${TRAZO_RELEASE:-trazo}"
CONTAINER_NAME="${TRAZO_CONTAINER:-trazo}"
PROXY_CONTAINER="${TRAZO_PROXY_CONTAINER:-trazo-proxy}"
DOCKER_NETWORK="${TRAZO_DOCKER_NETWORK:-trazo-net}"
IMAGE_NAME="${TRAZO_IMAGE:-ghcr.io/${REPO}}"
INSTALL_BASE="${TRAZO_INSTALL_DIR:-$HOME/.local/share/trazo}"
BIN_DIR="${TRAZO_BIN_DIR:-$HOME/.local/bin}"

ACTION=""
METHOD=""
DOMAIN_SET="0"

if [ -n "$DOMAIN" ]; then
  DOMAIN_SET="1"
fi

# Colores (si la salida es terminal)
if [ -t 1 ]; then
  BOLD="\033[1m"
  RED="\033[0;31m"
  GREEN="\033[0;32m"
  YELLOW="\033[0;33m"
  BLUE="\033[0;34m"
  RESET="\033[0m"
else
  BOLD="" RED="" GREEN="" YELLOW="" BLUE="" RESET=""
fi

info()  { printf "${BLUE}[trazo]${RESET} %s\n" "$*"; }
ok()    { printf "${GREEN}[ok]${RESET} %s\n" "$*"; }
warn()  { printf "${YELLOW}[aviso]${RESET} %s\n" "$*"; }
err()   { printf "${RED}[error]${RESET} %s\n" "$*" >&2; }

usage() {
  cat <<EOF
Uso: ./setup.sh [opciones]

Opciones:
  --action <install|update|reinstall|uninstall>   Acción a ejecutar
  --method <binary|docker|helm>                   Método de despliegue
  --domain <host>                                 Dominio para HTTPS/TLS (ej. trazo.midominio.com)
  --tls-email <email>                             Email para avisos de Let's Encrypt (opcional)
  --cluster-issuer <nombre>                       ClusterIssuer de cert-manager para Helm (por defecto: $CLUSTER_ISSUER)
  --repo <owner/repo>                             Repositorio GitHub (por defecto: $REPO)
  --version <latest|vX.Y.Z>                       Versión a instalar (por defecto: $VERSION)
  --port <puerto>                                 Puerto HTTP interno/local (por defecto: $PORT)
  --namespace <ns>                                Namespace de Kubernetes para Helm (por defecto: $NAMESPACE)
  -h, --help                                      Mostrar esta ayuda
EOF
}

parse_args() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --action)         ACTION="${2:-}"; shift 2 ;;
      --method)         METHOD="${2:-}"; shift 2 ;;
      --domain)         DOMAIN="${2:-}"; DOMAIN_SET="1"; shift 2 ;;
      --tls-email)      TLS_EMAIL="${2:-}"; shift 2 ;;
      --cluster-issuer) CLUSTER_ISSUER="${2:-}"; shift 2 ;;
      --repo)           REPO="${2:-}"; IMAGE_NAME="ghcr.io/${REPO}"; shift 2 ;;
      --version)        VERSION="${2:-}"; shift 2 ;;
      --port)           PORT="${2:-}"; shift 2 ;;
      --namespace)      NAMESPACE="${2:-}"; shift 2 ;;
      -h|--help)        usage; exit 0 ;;
      *)                err "Opción desconocida: $1"; usage; exit 1 ;;
    esac
  done
}

# Lectura segura incluso cuando se ejecuta con `curl ... | bash`
prompt_read() {
  local prompt_msg="$1"
  local reply=""
  if [ -r /dev/tty ]; then
    printf "%s" "$prompt_msg" >/dev/tty
    IFS= read -r reply </dev/tty
  else
    printf "%s" "$prompt_msg"
    IFS= read -r reply
  fi
  printf "%s" "$reply"
}

ask_action() {
  if [ -n "$ACTION" ]; then return; fi
  printf "\n${BOLD}¿Qué acción deseas realizar?${RESET}\n" >/dev/tty 2>/dev/null || printf "\n¿Qué acción deseas realizar?\n"
  cat <<'EOF' >/dev/tty 2>/dev/null || cat <<'EOF'
  1) Instalar
  2) Actualizar
  3) Reinstalar
  4) Desinstalar
EOF
  while true; do
    local choice
    choice="$(prompt_read "Selecciona una opción [1-4]: ")"
    case "$choice" in
      1|instalar|install)       ACTION="install"; break ;;
      2|actualizar|update)      ACTION="update"; break ;;
      3|reinstalar|reinstall)   ACTION="reinstall"; break ;;
      4|desinstalar|uninstall)  ACTION="uninstall"; break ;;
      *) warn "Opción no válida. Elige 1, 2, 3 o 4." ;;
    esac
  done
}

ask_method() {
  if [ -n "$METHOD" ]; then return; fi
  printf "\n${BOLD}¿Cómo deseas gestionar Trazo?${RESET}\n" >/dev/tty 2>/dev/null || printf "\n¿Cómo deseas gestionar Trazo?\n"
  cat <<'EOF' >/dev/tty 2>/dev/null || cat <<'EOF'
  1) Binario (nativo Rust + frontend empaquetado)
  2) Docker (contenedor + proxy HTTPS automático opcional)
  3) Helm (Kubernetes + Ingress/cert-manager)
EOF
  while true; do
    local choice
    choice="$(prompt_read "Selecciona un método [1-3]: ")"
    case "$choice" in
      1|binario|binary) METHOD="binary"; break ;;
      2|docker)         METHOD="docker"; break ;;
      3|helm)           METHOD="helm"; break ;;
      *) warn "Opción no válida. Elige 1, 2 o 3." ;;
    esac
  done
}

ask_domain() {
  if [ "$ACTION" = "uninstall" ] || [ "$DOMAIN_SET" = "1" ]; then return; fi
  printf "\n${BOLD}Configuración de dominio y certificado HTTPS/TLS${RESET}\n" >/dev/tty 2>/dev/null || printf "\nConfiguración de dominio y certificado HTTPS/TLS\n"
  local input_domain
  input_domain="$(prompt_read "Dominio donde se servirá (ej. trazo.midominio.com, vacío para solo HTTP local): ")"
  DOMAIN="$(printf "%s" "$input_domain" | sed -E 's#^https?://##; s#/.*$##; s/^[[:space:]]+|[[:space:]]+$//g')"
  DOMAIN_SET="1"

  if [ -n "$DOMAIN" ]; then
    if [ "$METHOD" = "helm" ]; then
      local issuer
      issuer="$(prompt_read "ClusterIssuer de cert-manager [${CLUSTER_ISSUER}]: ")"
      if [ -n "$issuer" ]; then
        CLUSTER_ISSUER="$issuer"
      fi
    elif [ -z "$TLS_EMAIL" ]; then
      TLS_EMAIL="$(prompt_read "Email para certificado Let's Encrypt (opcional, Enter para omitir): ")"
    fi
  fi
}

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    err "Se requiere '$1' instalado en el sistema."
    exit 1
  fi
}

detect_target() {
  local os arch
  os="$(uname -s | tr '[:upper:]' '[:lower:]')"
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64) arch="x86_64" ;;
    aarch64|arm64) arch="aarch64" ;;
    *) err "Arquitectura no soportada: $arch"; exit 1 ;;
  esac
  printf "%s-%s" "$os" "$arch"
}

write_caddyfile() {
  local dest="$1"
  local upstream="$2"
  {
    if [ -n "$TLS_EMAIL" ]; then
      printf "{\n  email %s\n}\n\n" "$TLS_EMAIL"
    fi
    printf "%s {\n  encode zstd gzip\n  reverse_proxy %s\n}\n" "$DOMAIN" "$upstream"
  } > "$dest"
}

# ==============================================================================
# MÉTODO 1: BINARIO
# ==============================================================================
binary_uninstall() {
  info "Desinstalando binario de Trazo..."
  rm -f "${BIN_DIR}/trazo"
  rm -rf "${INSTALL_BASE}"
  ok "Trazo (binario) desinstalado correctamente."
}

binary_install() {
  local target asset_url tmpdir
  target="$(detect_target)"
  mkdir -p "${INSTALL_BASE}" "${BIN_DIR}"

  if [ -f "./backend/Cargo.toml" ] && [ -f "./package.json" ] && { [ "$VERSION" = "local" ] || [ "$REPO" = "owner/trazo" ]; }; then
    info "Repositorio local detectado. Compilando desde código fuente con make build..."
    require_cmd make
    make build
    cp -f "./backend/target/release/trazo-server" "${INSTALL_BASE}/trazo-server"
    rm -rf "${INSTALL_BASE}/dist"
    cp -r "./dist" "${INSTALL_BASE}/dist"
  else
    require_cmd curl
    require_cmd tar
    tmpdir="$(mktemp -d)"
    trap 'rm -rf "${tmpdir:-}"' RETURN

    if [ "$VERSION" = "latest" ]; then
      asset_url="https://github.com/${REPO}/releases/latest/download/trazo-${target}.tar.gz"
    else
      asset_url="https://github.com/${REPO}/releases/download/${VERSION}/trazo-${target}.tar.gz"
    fi

    info "Descargando release desde ${asset_url}..."
    curl -fsSL "$asset_url" -o "${tmpdir}/trazo.tar.gz"
    tar -xzf "${tmpdir}/trazo.tar.gz" -C "${INSTALL_BASE}"
  fi

  chmod +x "${INSTALL_BASE}/trazo-server"

  cat > "${BIN_DIR}/trazo" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export PORT="\${PORT:-${PORT}}"
export SERVE_STATIC="1"
export STATIC_DIR="${INSTALL_BASE}/dist"
exec "${INSTALL_BASE}/trazo-server" "\$@"
EOF
  chmod +x "${BIN_DIR}/trazo"

  ok "Binario instalado en ${BIN_DIR}/trazo"

  if [ -n "$DOMAIN" ]; then
    write_caddyfile "${INSTALL_BASE}/Caddyfile" "127.0.0.1:${PORT}"
    ok "Caddyfile con HTTPS automático generado en ${INSTALL_BASE}/Caddyfile para ${DOMAIN}"
    info "Inicia el servidor con 'trazo' y activa HTTPS/TLS con: sudo caddy run --config ${INSTALL_BASE}/Caddyfile"
  else
    info "Ejecuta 'trazo' para iniciar el servidor en http://localhost:${PORT}"
  fi

  if [[ ":${PATH}:" != *":${BIN_DIR}:"* ]]; then
    warn "Añade '${BIN_DIR}' a tu PATH para ejecutar 'trazo' directamente."
  fi
}

handle_binary() {
  case "$ACTION" in
    install)
      if [ -x "${BIN_DIR}/trazo" ]; then
        warn "Trazo ya parece estar instalado en ${BIN_DIR}/trazo. Usa 'actualizar' o 'reinstalar' si deseas sobreescribirlo."
      fi
      binary_install
      ;;
    update)
      info "Actualizando binario de Trazo..."
      binary_install
      ;;
    reinstall)
      binary_uninstall
      binary_install
      ;;
    uninstall)
      binary_uninstall
      ;;
  esac
}

# ==============================================================================
# MÉTODO 2: DOCKER
# ==============================================================================
docker_resolve_image() {
  local tag="$VERSION"
  if [ "$tag" != "latest" ]; then
    tag="${tag#v}"
  fi
  if [ -f "./Dockerfile" ] && [ "$REPO" = "owner/trazo" ]; then
    IMAGE_NAME="trazo:local"
    info "Construyendo imagen Docker local (${IMAGE_NAME})..."
    docker build -t "$IMAGE_NAME" .
  else
    IMAGE_NAME="ghcr.io/${REPO}:${tag}"
    info "Descargando imagen Docker ${IMAGE_NAME}..."
    docker pull "$IMAGE_NAME"
  fi
}

docker_stop_rm() {
  for cname in "${PROXY_CONTAINER}" "${CONTAINER_NAME}"; do
    if docker ps -a --format '{{.Names}}' | grep -qx "${cname}"; then
      info "Deteniendo y eliminando contenedor '${cname}'..."
      docker rm -f "${cname}" >/dev/null
    fi
  done
}

docker_run() {
  if [ -n "$DOMAIN" ]; then
    mkdir -p "${INSTALL_BASE}"
    write_caddyfile "${INSTALL_BASE}/Caddyfile" "${CONTAINER_NAME}:3000"

    if ! docker network ls --format '{{.Name}}' | grep -qx "${DOCKER_NETWORK}"; then
      docker network create "${DOCKER_NETWORK}" >/dev/null
    fi

    info "Iniciando contenedor '${CONTAINER_NAME}' en red interna '${DOCKER_NETWORK}'..."
    docker run -d \
      --name "${CONTAINER_NAME}" \
      --network "${DOCKER_NETWORK}" \
      --restart unless-stopped \
      -e PORT=3000 \
      -e SERVE_STATIC=1 \
      "${IMAGE_NAME}" >/dev/null

    info "Iniciando proxy Caddy (${PROXY_CONTAINER}) con certificado automático Let's Encrypt para ${DOMAIN}..."
    docker run -d \
      --name "${PROXY_CONTAINER}" \
      --network "${DOCKER_NETWORK}" \
      --restart unless-stopped \
      -p 80:80 \
      -p 443:443 \
      -v "${INSTALL_BASE}/Caddyfile:/etc/caddy/Caddyfile:ro" \
      -v trazo-caddy-data:/data \
      -v trazo-caddy-config:/config \
      caddy:2-alpine >/dev/null

    ok "Trazo corriendo con HTTPS automático en https://${DOMAIN} (asegura DNS A/AAAA apuntando a este servidor)"
  else
    info "Iniciando contenedor '${CONTAINER_NAME}' en el puerto ${PORT}..."
    docker run -d \
      --name "${CONTAINER_NAME}" \
      --restart unless-stopped \
      -p "${PORT}:3000" \
      -e PORT=3000 \
      -e SERVE_STATIC=1 \
      "${IMAGE_NAME}" >/dev/null
    ok "Trazo corriendo en Docker en http://localhost:${PORT}"
  fi
}

handle_docker() {
  require_cmd docker
  case "$ACTION" in
    install)
      docker_resolve_image
      docker_stop_rm
      docker_run
      ;;
    update)
      info "Actualizando contenedor Docker de Trazo..."
      docker_resolve_image
      docker_stop_rm
      docker_run
      ;;
    reinstall)
      docker_stop_rm
      docker rmi -f "${IMAGE_NAME}" >/dev/null 2>&1 || true
      docker_resolve_image
      docker_run
      ;;
    uninstall)
      docker_stop_rm
      docker network rm "${DOCKER_NETWORK}" >/dev/null 2>&1 || true
      docker rmi -f "${IMAGE_NAME}" "trazo:local" >/dev/null 2>&1 || true
      rm -f "${INSTALL_BASE}/Caddyfile"
      ok "Contenedores y red de Trazo eliminados."
      ;;
  esac
}

# ==============================================================================
# MÉTODO 3: HELM (KUBERNETES)
# ==============================================================================
helm_chart_ref() {
  if [ -d "./charts/trazo" ]; then
    printf "./charts/trazo"
  elif [ "$VERSION" = "latest" ]; then
    printf "https://github.com/%s/releases/latest/download/trazo-helm-chart.tgz" "$REPO"
  else
    printf "https://github.com/%s/releases/download/%s/trazo-helm-chart.tgz" "$REPO" "$VERSION"
  fi
}

helm_extra_args() {
  local -n out_arr="$1"
  local img_tag="$VERSION"
  if [ "$img_tag" != "latest" ]; then
    img_tag="${img_tag#v}"
  fi

  out_arr=(
    --namespace "${NAMESPACE}"
    --create-namespace
    --set "image.repository=ghcr.io/${REPO}"
    --set "image.tag=${img_tag}"
    --set "service.port=${PORT}"
  )

  if [ -n "$DOMAIN" ]; then
    out_arr+=(
      --set "ingress.enabled=true"
      --set "ingress.host=${DOMAIN}"
      --set "ingress.tls.enabled=true"
      --set "ingress.tls.clusterIssuer=${CLUSTER_ISSUER}"
    )
  else
    out_arr+=(--set "ingress.enabled=false")
  fi
}

handle_helm() {
  require_cmd helm
  local chart_ref
  chart_ref="$(helm_chart_ref)"
  local args=()
  helm_extra_args args

  case "$ACTION" in
    install)
      info "Instalando Trazo con Helm en namespace '${NAMESPACE}'..."
      helm install "${RELEASE_NAME}" "${chart_ref}" "${args[@]}"
      if [ -n "$DOMAIN" ]; then
        ok "Release Helm '${RELEASE_NAME}' instalado con Ingress + TLS (${CLUSTER_ISSUER}) en https://${DOMAIN}"
      else
        ok "Release Helm '${RELEASE_NAME}' instalado en namespace '${NAMESPACE}'."
      fi
      ;;
    update)
      info "Actualizando Trazo con Helm en namespace '${NAMESPACE}'..."
      helm upgrade --install "${RELEASE_NAME}" "${chart_ref}" "${args[@]}"
      ok "Release Helm '${RELEASE_NAME}' actualizado."
      ;;
    reinstall)
      info "Reinstalando release Helm '${RELEASE_NAME}'..."
      helm uninstall "${RELEASE_NAME}" --namespace "${NAMESPACE}" >/dev/null 2>&1 || true
      helm install "${RELEASE_NAME}" "${chart_ref}" "${args[@]}"
      ok "Release Helm '${RELEASE_NAME}' reinstalado."
      ;;
    uninstall)
      info "Desinstalando release Helm '${RELEASE_NAME}' de namespace '${NAMESPACE}'..."
      helm uninstall "${RELEASE_NAME}" --namespace "${NAMESPACE}"
      ok "Release Helm '${RELEASE_NAME}' desinstalado."
      ;;
  esac
}

main() {
  parse_args "$@"
  printf "${BOLD}=== Trazo Setup ===${RESET}\n"
  ask_action
  ask_method
  ask_domain

  info "Acción: ${ACTION} | Método: ${METHOD}${DOMAIN:+ | Dominio: ${DOMAIN}}"
  case "$METHOD" in
    binary) handle_binary ;;
    docker) handle_docker ;;
    helm)   handle_helm ;;
    *) err "Método inválido: ${METHOD}"; exit 1 ;;
  esac
}

main "$@"
