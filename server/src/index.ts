import express from "express";
import cors from "cors";
import helmet from "helmet";
import { createServer } from "http";
import { Server } from "socket.io";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { errorHandler } from "./middleware/error.middleware";
import routes from "./routes";
import { auth } from "./config/auth";
import { toNodeHandler } from "better-auth/node";
import { globalLimiter, authLimiter } from "./middleware/rateLimiter";

const app = express();
const httpServer = createServer(app);

export const io = new Server(httpServer, {
  cors: {
    origin: env.FRONTEND_URL,
    credentials: true,
  },
});

// Middleware
app.use(helmet());
app.use(cors({
  origin: env.FRONTEND_URL,
  credentials: true,
}));
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Apply global rate limiter
app.use(globalLimiter);

// Better Auth
app.all("/api/auth/{*splat}", authLimiter, toNodeHandler(auth));

// API Routes
app.use("/api", routes);

// WebSocket setup
io.on("connection", (socket) => {
  logger.info(`WebSocket client connected: ${socket.id}`);
  
  socket.on("disconnect", () => {
    logger.info(`WebSocket client disconnected: ${socket.id}`);
  });
});

// Error handling
app.use(errorHandler);

// Start server
httpServer.listen(env.PORT, () => {
  logger.info(`🚀 NIDS Backend running on http://localhost:${env.PORT}`);
  logger.info(`🔌 WebSocket server attached`);
});
