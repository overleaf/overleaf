#!/bin/bash
set -e -o pipefail

# generate secrets and defines them as environment variables
# https://github.com/phusion/baseimage-docker#centrally-defining-your-own-environment-variables

WEB_API_PASSWORD_FILE=/etc/container_environment/WEB_API_PASSWORD
STAGING_PASSWORD_FILE=/etc/container_environment/STAGING_PASSWORD # HTTP auth for history-v1
V1_HISTORY_PASSWORD_FILE=/etc/container_environment/V1_HISTORY_PASSWORD
CRYPTO_RANDOM_FILE=/etc/container_environment/CRYPTO_RANDOM
OT_JWT_AUTH_KEY_FILE=/etc/container_environment/OT_JWT_AUTH_KEY

generate_secret () {
  dd if=/dev/urandom bs=1 count=32 2>/dev/null | base64 -w 0 | rev | cut -b 2- | rev | tr -d '\n+/'
}

# Only generate what is missing, to keep the secrets that are set through the environment
for file in "$WEB_API_PASSWORD_FILE" "$CRYPTO_RANDOM_FILE" "$OT_JWT_AUTH_KEY_FILE"
do
  if [ ! -f "$file" ]
  then
    echo "generating random secret for $(basename "$file")"
    SECRET=$(generate_secret)
    echo "${SECRET}" > "$file"
  fi
done

# STAGING_PASSWORD and V1_HISTORY_PASSWORD have to match
if [ ! -f "$STAGING_PASSWORD_FILE" ] && [ ! -f "$V1_HISTORY_PASSWORD_FILE" ]
then
  echo "generating random secret for STAGING_PASSWORD and V1_HISTORY_PASSWORD"
  SECRET=$(generate_secret)
  echo "${SECRET}" > "$STAGING_PASSWORD_FILE"
fi
[ -f "$STAGING_PASSWORD_FILE" ] || cp "$V1_HISTORY_PASSWORD_FILE" "$STAGING_PASSWORD_FILE"
[ -f "$V1_HISTORY_PASSWORD_FILE" ] || cp "$STAGING_PASSWORD_FILE" "$V1_HISTORY_PASSWORD_FILE"
