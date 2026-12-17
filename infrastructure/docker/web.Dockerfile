FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web

RUN npm install --workspaces --include-workspace-root

WORKDIR /app/apps/web

EXPOSE 3000

CMD ["npm", "run", "dev"]
