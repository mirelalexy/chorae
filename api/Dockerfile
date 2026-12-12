# A minimal Node image, without extra tools.
FROM node:22-slim

# Enable production mode. Express hides error details from clients.
ENV NODE_ENV=production

WORKDIR /app

# Copy these two files first, so dependencies stay cached.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy the code. Runs again after code changes.
COPY . .

# Run the app as a node user, not root.
USER node

# Document the port the app listens on.
EXPOSE 3000

# Load TypeScript support through tsx when starting the server.
CMD ["node", "--import", "tsx", "src/server.ts"]