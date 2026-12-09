# One image per Go service:  docker build -f deploy/go.Dockerfile --build-arg SERVICE=api .
FROM golang:1.24-alpine AS build
ARG SERVICE
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY services ./services
RUN set -e; \
    case "$SERVICE" in \
      analyzer) pkg=./services/analyzer/cmd/analyzer ;; \
      reclaim)  pkg=./cmd/reclaim ;; \
      *)        pkg=./services/$SERVICE ;; \
    esac; \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/app "$pkg"; \
    mkdir -p /out/reports

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/app /app
# writable by nonroot; a fresh named volume mounted here inherits this owner
COPY --from=build --chown=65532:65532 /out/reports /reports
USER nonroot
ENTRYPOINT ["/app"]
