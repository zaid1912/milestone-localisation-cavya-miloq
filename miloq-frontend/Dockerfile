# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install all dependencies (including devDependencies for build)
RUN npm install --legacy-peer-deps

# Copy source code
COPY . .

# Accept build arguments and set as environment variables for Vite
ARG VITE_API_BASE_URL


ENV VITE_API_BASE_URL=$VITE_API_BASE_URL


# Build the static files (environment variables will be embedded)
RUN npm run build

# Production stage - lightweight image
FROM node:20-alpine

WORKDIR /app

# Install serve globally for serving static files
RUN npm install -g serve@14.2.3

# Copy only the built static files
COPY --from=builder /app/dist ./dist

# Expose port (Railway will set PORT env var)
EXPOSE 8080

# Serve static files with SPA fallback
CMD serve -s dist -l ${PORT:-8080}
