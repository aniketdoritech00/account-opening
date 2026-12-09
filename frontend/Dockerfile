FROM node:22.12-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx ng build --configuration production

# nginx serves the SPA and proxies /api to the backend (same origin, so cookies stay SameSite=Strict)
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/frontend/browser /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=20s --timeout=5s CMD wget -qO- http://localhost:8080/ || exit 1
