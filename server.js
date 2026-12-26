const http = require("http");
const fs = require("fs");
const WebSocket = require("ws");

const rooms = ["#general", "#random", "#homework"];

// send the html page to the browser
const server = http.createServer(function (req, res) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(fs.readFileSync(__dirname + "/index.html"));
});

const wss = new WebSocket.Server({ server: server });

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

// send to everyone in one room
function sendToRoom(room, data) {
  wss.clients.forEach(function (client) {
    if (client.room === room) {
      send(client, data);
    }
  });
}

// names of the people in one room
function getNames(room) {
  const names = [];
  wss.clients.forEach(function (client) {
    if (client.room === room && client.readyState === WebSocket.OPEN) {
      names.push(client.name);
    }
  });
  return names;
}

// tell every joined user who is in this room
function updateUsers(room) {
  const data = { type: "users", room: room, names: getNames(room) };
  wss.clients.forEach(function (client) {
    if (client.name) {
      send(client, data);
    }
  });
}

function isTaken(name) {
  let taken = false;
  wss.clients.forEach(function (client) {
    if (client.name && client.name.toLowerCase() === name.toLowerCase()) {
      taken = true;
    }
  });
  return taken;
}

function enterRoom(ws, room) {
  sendToRoom(room, { type: "notice", message: ws.name + " joined " + room });
  ws.room = room;
  send(ws, { type: "joined", name: ws.name, room: room });
  updateUsers(room);
}

function leaveRoom(ws) {
  const oldRoom = ws.room;
  ws.room = null;
  sendToRoom(oldRoom, { type: "notice", message: ws.name + " left " + oldRoom });
  updateUsers(oldRoom);
}

wss.on("connection", function (ws) {
  ws.on("message", function (text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      return; // ignore bad messages
    }
    if (!data) return;

    // the first message must be "join"
    if (!ws.name) {
      if (data.type !== "join") return;
      const name = String(data.name || "").trim();

      if (name === "") {
        send(ws, { type: "error", message: "Please enter a name" });
      } else if (name.length > 20) {
        send(ws, { type: "error", message: "Name is longer than 20 characters" });
      } else if (isTaken(name)) {
        send(ws, { type: "error", message: "Name is already taken" });
      } else {
        ws.name = name;
        enterRoom(ws, "#general");
        updateUsers("#random");
        updateUsers("#homework");
      }
      return;
    }

    if (data.type === "switch" && rooms.includes(data.room) && data.room !== ws.room) {
      leaveRoom(ws);
      enterRoom(ws, data.room);
    }

    if (data.type === "chat") {
      const message = String(data.text || "").trim();
      if (message !== "") {
        // we use ws.name, never a name sent by the browser
        sendToRoom(ws.room, { type: "chat", from: ws.name, text: message });
      }
    }

    if (data.type === "typing") {
      sendToRoom(ws.room, { type: "typing", name: ws.name });
    }
  });

  // runs when the tab is closed
  ws.on("close", function () {
    if (ws.name) {
      leaveRoom(ws);
    }
  });
});

server.listen(3000, function () {
  console.log("Open http://localhost:3000");
});
