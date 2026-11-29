FROM node:22.13-alpine
ENV NODE_ENV=production PORT=8791 HOST=0.0.0.0 IZAKHONO_CREDIT_READINESS_DB=/app/data/credit-readiness.sqlite
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN mkdir -p /app/data && chown -R node:node /app
VOLUME ["/app/data"]
EXPOSE 8791
USER node
CMD ["npm","start"]
