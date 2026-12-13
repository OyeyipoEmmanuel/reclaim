#!/bin/sh
# Starts the indexer and the analyzer schedule in the background, then the API
# in the foreground on $PORT (set by the host). If the indexer stops, it is
# restarted; its progress is saved in the database, so it carries on.
set -u

# The API migrates the schema on start; the indexer waits a few seconds for it.
ADDR=":${PORT:-8080}"
export ADDR

(
  sleep 5
  while true; do
    indexer
    echo "start: indexer exited ($?), restarting in 15s"
    sleep 15
  done
) &

if [ "${ANALYZE_EVERY_HOURS:-6}" != "0" ]; then
  (
    sleep "${ANALYZE_FIRST_DELAY:-300}"
    while true; do
      analyzer || echo "start: analyzer failed ($?)"
      sleep $(( ${ANALYZE_EVERY_HOURS:-6} * 3600 ))
    done
  ) &
fi

exec api
