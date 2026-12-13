# API, indexer and analyzer in one container, for hosts whose free plan has a
# single web service and no background workers (Render). The API serves on
# $PORT; the indexer runs alongside it, and the analyzer runs every few hours.
# Raw chain data comes from a public tx-indexer (TXINDEXER_URL), so there is no
# tx-indexer to run here.
#
#   docker build -f deploy/render.Dockerfile -t reclaim-backend .
FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY services ./services
RUN set -e; for s in api indexer; do \
      CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/$s ./services/$s; \
    done; \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/analyzer ./services/analyzer/cmd/analyzer

FROM alpine:3.21
# TLS roots from the build stage, so this stage needs no package downloads.
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN adduser -D -u 10001 reclaim && mkdir -p /reports && chown reclaim /reports
COPY --from=build /out/ /usr/local/bin/
COPY deploy/render-start.sh /usr/local/bin/start
USER reclaim
ENV REPORT_DIR=/reports
EXPOSE 8080
CMD ["/bin/sh", "/usr/local/bin/start"]
