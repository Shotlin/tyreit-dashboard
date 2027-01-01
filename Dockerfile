# The dashboard as static files. The backend address is fixed when the image is built:
#   docker build --build-arg VITE_API_URL=https://api.example.com -t tyreit-dashboard .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL
# Without an address the build would be the sample version with its account list.
RUN test -n "$VITE_API_URL" || (echo "Set --build-arg VITE_API_URL" && exit 1)
RUN VITE_API_URL="$VITE_API_URL" npm run build

FROM nginx:1.28-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
