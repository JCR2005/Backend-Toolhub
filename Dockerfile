FROM node:18-alpine

WORKDIR /usr/src/app

# Copy package manifests first for caching
COPY package*.json ./

# Install production dependencies
RUN npm ci --only=production

# Copy app source
COPY . .

# Create uploads dir and run as non-root
RUN addgroup -S app && adduser -S app -G app
RUN mkdir -p /usr/src/app/uploads && chown -R app:app /usr/src/app

USER app

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "server.js"]
