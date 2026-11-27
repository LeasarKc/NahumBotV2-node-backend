import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import WebSocket from "ws";
import { HTTP_SERVER_PORT, ROBOT_API_URL } from "../constants";

export function initServer(): ServerInstances {
  const app = express();

  app.use(
    cors({
      origin: "*",
      methods: ["GET", "POST", "PUT", "OPTIONS"],
      allowedHeaders: ["Content-Type"],
    })
  );
  app.use(express.json());

  console.log("Robot API URL configurada:", ROBOT_API_URL);

  const wsBaseUrl = ROBOT_API_URL.replace(/^http/, "ws");
  // const gpsSocket = new WebSocket(`${wsBaseUrl}/current-location`)
  const cameraSocket = new WebSocket(`${wsBaseUrl}/socket-camera`);
  cameraSocket.on("error", (err) => {
    console.warn(
      `No se pudo conectar al WebSocket de cámara (${wsBaseUrl}/socket-camera): ${err.message}`
    );
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  // Iniciar el servidor
  server.listen(HTTP_SERVER_PORT, () => {
    console.log(`Servidor escuchando en http://localhost:${HTTP_SERVER_PORT}`);
  });

  return {
    // gpsSocket,
    cameraSocket,
    server,
    app,
    io,
  };
}

export interface ServerInstances {
  // gpsSocket: WebSocket
  cameraSocket: WebSocket;
  server: http.Server;
  io: Server;
  app: express.Application;
}
