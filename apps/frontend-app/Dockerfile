FROM nginx:alpine

ENV SPRING_UPSTREAM=springboot-service:8888 \
    NODE_UPSTREAM=nodejs-service:3000 \
    PUBLIC_SPRING_BASE=/api \
    PUBLIC_NODE_BASE=/node \
    PUBLIC_ICONS_CSS_URL=https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css \
    NGINX_ENVSUBST_FILTER="^(SPRING_UPSTREAM|NODE_UPSTREAM|PUBLIC_SPRING_BASE|PUBLIC_NODE_BASE|PUBLIC_ICONS_CSS_URL)$"

COPY nginx/default.conf.template /etc/nginx/templates/
COPY dist/ /usr/share/nginx/html/
