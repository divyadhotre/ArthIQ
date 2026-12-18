FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web

RUN npm install --workspaces --include-workspace-root && \
    npm run build --workspace @arthiq/web

WORKDIR /app/apps/web

EXPOSE 3000

CMD ["npm", "run", "start"]
