#!/bin/sh
# Builds DATABASE_URL from its parts when it is not set, then runs the given command.
# ECS injects the parts from Secrets Manager; the credentials are alphanumeric, so no URL escaping.
# sslmode=no-verify encrypts the connection (RDS requires TLS) without checking the RDS certificate.
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  : "${DB_HOST:?DB_HOST or DATABASE_URL is required}"
  : "${DB_USER:?DB_USER is required}"
  : "${DB_PASSWORD:?DB_PASSWORD is required}"
  : "${DB_NAME:?DB_NAME is required}"
  DATABASE_URL="postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT:-5432}/${DB_NAME}?sslmode=no-verify"
  export DATABASE_URL
fi

exec "$@"
