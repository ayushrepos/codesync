const http = require('http');
const path = require('path');
const fs = require('fs/promises');
const express = require('express');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();

function sanitizeRoomId(raw) {
  const cleaned = String(raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || 'default';
}

async function getOrLoadRoom(roomId) {
  if (rooms.has(roomId)) {
    return rooms.get(roomId);
  }

  let initialContent = '';
  const filePath = path.join(DATA_DIR, `${roomId}.txt`);

  try {
    initialContent = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`Failed to read room "${roomId}":`, err);
    }
  }

  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      content: initialContent,
      clients: new Set(),
      saveTimer: null,
    });
  }

  return rooms.get(roomId);
}

function scheduleAsyncSave(roomId, room) {
  if (room.saveTimer) {
    clearTimeout(room.saveTimer);
  }

  room.saveTimer = setTimeout(async () => {
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const filePath = path.join(DATA_DIR, `${roomId}.txt`);
      await fs.writeFile(filePath, room.content, 'utf8');
    } catch (err) {
      console.error(`Failed to save room "${roomId}":`, err);
    }
  }, 500);
}

function broadcastAsyncEdit(room, senderWs, content) {
  for (const client of room.clients) {
    if (client !== senderWs && client.readyState === client.OPEN) {
      client.send(JSON.stringify({
        type: 'async-edit',
        content,
      }));
    }
  }
}

wss.on('connection', async (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const roomId = sanitizeRoomId(url.searchParams.get('room'));
  const room = await getOrLoadRoom(roomId);

  room.clients.add(ws);

  // 1. Initial full-state SYNC
  ws.send(JSON.stringify({
    type: 'sync',
    content: room.content,
    peers: room.clients.size,
  }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'async-edit' && typeof msg.content === 'string') {
      room.content = msg.content;
      broadcastAsyncEdit(room, ws, room.content);
      scheduleAsyncSave(roomId, room);
    } else if (msg.type === 'request-sync') {
      ws.send(JSON.stringify({
        type: 'sync',
        content: room.content,
        peers: room.clients.size,
      }));
    }
  });

  ws.on('close', () => {
    room.clients.delete(ws);
    if (room.clients.size === 0) {
      setTimeout(() => {
        if (room.clients.size === 0) {
          rooms.delete(roomId);
        }
      }, 2000);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Collaborative editor running at http://localhost:${PORT}`);
});