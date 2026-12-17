import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import WebSocket from "ws";
import { HTTP_SERVER_PORT, ROBOT_API_URL } from "../constants";

export interface ManagedWebSocket {
  onMessage(handler: (data: WebSocket.RawData) => void): void;
  isConnected(): boolean;
  close(): void;
}

function createManagedWebSocket(
  url: string,
  label: string,
  reconnectDelayMs = 3000
): ManagedWebSocket {
  let socket: WebSocket | null = null;
  let messageHandler: ((data: WebSocket.RawData) => void) | null = null;
  let reconnectTimer: NodeJS.Timeout | null = null;
  let isClosing = false;
  let hasLoggedError = false;

  const scheduleReconnect = () => {
    if (isClosing || reconnectTimer) {
      return;
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, reconnectDelayMs);
  };

  const connect = () => {
    if (isClosing) {
      return;
    }

    const ws = new WebSocket(url);
    socket = ws;

    ws.on("open", () => {
      hasLoggedError = false;
      console.log(`Conectado al WebSocket de ${label} (${url})`);
    });

    ws.on("message", (data) => {
      messageHandler?.(data);
    });

    ws.on("error", (err) => {
      if (!hasLoggedError) {
        console.warn(
          `No se pudo conectar al WebSocket de ${label} (${url}): ${err.message}. Reintentando cada ${reconnectDelayMs / 1000}s...`
        );
        hasLoggedError = true;
      }
    });

    ws.on("close", () => {
      if (socket === ws) {
        socket = null;
      }
      if (!isClosing) {
        scheduleReconnect();
      }
    });
  };

  connect();

  return {
    onMessage(handler) {
      messageHandler = handler;
    },
    isConnected() {
      return socket?.readyState === WebSocket.OPEN;
    },
    close() {
      isClosing = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (socket) {
        socket.removeAllListeners();
        socket.terminate();
        socket = null;
      }
    },
  };
}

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
  const gpsSocket = createManagedWebSocket(`${wsBaseUrl}/current-location`, "GPS");
  const cameraSocket = createManagedWebSocket(`${wsBaseUrl}/socket-camera`, "cámara");
  const statusSocket = createManagedWebSocket(`${wsBaseUrl}/socket-status`, "estado");
  const lidarSocket = createManagedWebSocket(`${wsBaseUrl}/socket-lidar`, "LiDAR");

  const server = http.createServer(app);
  const io = new Server(server, {
    maxHttpBufferSize: 5e6,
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
    gpsSocket,
    cameraSocket,
    statusSocket,
    lidarSocket,
    server,
    app,
    io,
  };
}

export interface ServerInstances {
  gpsSocket: ManagedWebSocket;
  cameraSocket: ManagedWebSocket;
  statusSocket: ManagedWebSocket;
  lidarSocket: ManagedWebSocket;
  server: http.Server;
  io: Server;
  app: express.Application;
}
