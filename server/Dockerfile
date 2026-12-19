FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY src ./src
COPY demo ./demo

EXPOSE 5000

CMD ["npm", "start"]
