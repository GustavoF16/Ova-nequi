FROM node:24 AS build

# El commit y la rama llegan como build-args (el contexto de Docker no tiene
# .git) para que la cabecera del log exportado identifique el despliegue.
ARG GIT_COMMIT=desconocido
ARG GIT_BRANCH=desconocida
ENV GIT_COMMIT=$GIT_COMMIT
ENV GIT_BRANCH=$GIT_BRANCH

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/www /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]