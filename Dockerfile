FROM node:22-alpine AS build
# One Dockerfile, two frontend apps (Amjad 2026-07-13): compose passes
# APP=microspot (map, :8081) or APP=dashboard (admin, :8082).
ARG APP=microspot
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx nx build $APP --skip-nx-cache

FROM nginx:1.27-alpine
ARG APP=microspot
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /build/dist/apps/$APP/browser /usr/share/nginx/html
EXPOSE 80
