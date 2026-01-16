FROM node:20-alpine

WORKDIR /app/apps/api

COPY apps/api/package*.json ./
COPY apps/api/certs ./certs
ARG NPM_CONFIG_REGISTRY
ARG NPM_CONFIG_STRICT_SSL
ARG NPM_CONFIG_CAFILE
RUN if [ -n "$NPM_CONFIG_REGISTRY" ]; then npm config set registry "$NPM_CONFIG_REGISTRY"; fi \
  && if [ -n "$NPM_CONFIG_CAFILE" ]; then npm config set cafile "$NPM_CONFIG_CAFILE"; fi \
  && if [ -n "$NPM_CONFIG_STRICT_SSL" ]; then npm config set strict-ssl "$NPM_CONFIG_STRICT_SSL"; fi \
  && npm install --omit=dev

COPY apps/api ./
COPY apps/web /app/apps/web

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

CMD ["node", "src/index.js"]
