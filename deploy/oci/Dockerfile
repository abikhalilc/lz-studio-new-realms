# OCI Landing Zone Studio: the web app and its realm-administration server.
# Build from the repository root: the app bundles ../../gen and LICENSE.txt.
#   docker build -f deploy/oci/Dockerfile --build-arg BASE_PATH=/lzstudio/ .

# Go 1.26 and Binaryen compile the browser Jsonnet runtime (3rd/go-jsonnet).
FROM golang:1.26-bookworm AS go

FROM node:24-bookworm AS build
COPY --from=go /usr/local/go /usr/local/go
ENV PATH=/usr/local/go/bin:$PATH
WORKDIR /src
COPY LICENSE.txt ./
COPY gen gen
COPY addons/oci-landingzone-studio addons/oci-landingzone-studio
WORKDIR /src/addons/oci-landingzone-studio
RUN npm ci --no-audit --no-fund
# The path the app is published under (the gateway route), with slashes.
ARG BASE_PATH=/lzstudio/
RUN npm run build -- --base "$BASE_PATH"

FROM node:24-bookworm-slim
ARG COMMIT=unknown
LABEL org.opencontainers.image.revision=$COMMIT
# Same layout as the repository: the server reads ../../gen/realm-defaults.json.
WORKDIR /repo/addons/oci-landingzone-studio
COPY gen/realm-defaults.json /repo/gen/realm-defaults.json
COPY --from=build /src/addons/oci-landingzone-studio/dist dist
COPY addons/oci-landingzone-studio/server server
COPY addons/oci-landingzone-studio/shared shared
COPY addons/oci-landingzone-studio/package.json ./
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production \
    STUDIO_API_HOST=0.0.0.0 \
    STUDIO_API_PORT=8787 \
    STUDIO_DATA_DIR=/data \
    STUDIO_SECURE_COOKIES=1 \
    STUDIO_COMMIT=$COMMIT
USER node
VOLUME /data
EXPOSE 8787
CMD ["node", "--experimental-strip-types", "server/index.ts"]
