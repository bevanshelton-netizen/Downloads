FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 CROWNE_HAIR_DIRECT_CHECKOUT=false
COPY crowne-hair/package.json ./package.json
COPY crowne-hair/server.mjs ./server.mjs
COPY crowne-hair/public ./public
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>r.ok?process.exit(0):process.exit(1)).catch(()=>process.exit(1))"
USER node
CMD ["node","server.mjs"]
