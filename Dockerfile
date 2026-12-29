FROM node:24-alpine
WORKDIR /app
COPY package.json LICENSE ./
COPY server server
COPY public public
COPY agent agent
RUN mkdir /data && chown node:node /data
ENV DATA_DIR=/data PORT=8080 NODE_ENV=production
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/api/status || exit 1
CMD ["node", "server/index.js"]
