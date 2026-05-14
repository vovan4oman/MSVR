const express = require("express");
const WebSocket = require("ws");

const app = express();
app.use(express.json());

let latestData = null;

const wss = new WebSocket.Server({ port: 8080 });

wss.on("connection", (ws) => {
    console.log("Client connected");
    
    const interval = setInterval(() => {
        if (latestData) {
            ws.send(JSON.stringify(latestData));
        }
    }, 70); 

    ws.on("close", () => {
        clearInterval(interval);
    });
});

app.post("/data", (req, res) => {
    latestData = req.body;
    res.sendStatus(200);
});

app.listen(3000, () => {
    console.log("HTTP server on 3000");
});