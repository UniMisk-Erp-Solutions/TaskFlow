require("dotenv").config();
const express = require("express");
const cors = require("cors");
const compression = require("compression");
const path = require("path");

const authRoutes = require("./src/routes/auth");
const projectRoutes = require("./src/routes/projects");
const taskRoutes = require("./src/routes/tasks");
const meetingRoutes = require("./src/routes/meetings");
const aiRoutes = require("./src/routes/ai");
const adminRoutes = require("./src/routes/admin");
const notificationRoutes = require("./src/routes/notifications");

const app = express();

// gzip every JSON / text response: task and meeting lists shrink by roughly 80%.
app.use(compression());

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server tools without Origin header.
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("CORS: Origin not allowed"));
    },
    credentials: true,
  })
);
// OCR images are base64 encoded in /api/ai/query (up to three files, each capped by the
// Edge Function). The default 100 KB JSON parser limit rejected them before the route ran.
app.use(express.json({ limit: "25mb" }));

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/meetings", meetingRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);

// Serve frontend static files
app.use(
  express.static(path.join(__dirname, "frontend/dist"), {
    setHeaders(res, filePath) {
      // Hashed build files never change; the HTML entry must always be re-checked.
      if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    },
  })
);

// SPA fallback - serve index.html for any non-API routes
app.get(/^(?!\/api).*$/, (req, res) => {
  res.sendFile(path.join(__dirname, "frontend/dist/index.html"));
});

app.get("/", (req, res) => res.send("API Running..."));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on ${PORT}`));
