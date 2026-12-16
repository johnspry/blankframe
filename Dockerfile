# The hosted demo: BlankFrame (Next.js) plus the pretend services, on one machine.
# Each service keeps its own port, so each is still its own origin (spec §18).
FROM node:22-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
# Dev dependencies too: the mocks run with tsx and bundle their pages with esbuild.
RUN npm ci

COPY . .

# Baked into the browser code at build time: where the demo services live.
ARG NEXT_PUBLIC_BF_APPS_HOST
ENV NEXT_PUBLIC_BF_APPS_HOST=$NEXT_PUBLIC_BF_APPS_HOST
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000 4001 4002 4003 4004 4005 4006
CMD ["npm", "run", "start:demo"]
