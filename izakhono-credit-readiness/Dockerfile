FROM node:22-alpine
ENV NODE_ENV=production PORT=8791
WORKDIR /app
COPY package.json ./
COPY src ./src
EXPOSE 8791
USER node
CMD ["npm","start"]