# Higher or Lower Showdown

Live classroom game. The teacher hosts on the projector; students scan a QR code.

## Put it online
1. Create a new empty GitHub repo and add these files (keep the folders).
2. In Render: New > Blueprint, pick the repo.
3. When asked for HOST_PASSWORD, type a password only you know.
4. Open `https://<your-app>.onrender.com/host` on the classroom computer.

Run locally: `HOST_PASSWORD=something node server.js`, then open http://localhost:3000/host

## Class day
- Render's free plan sleeps when idle: open the host page a few minutes before class.
- Games live in memory. Do not deploy or restart during class.
- Click a name in the lobby to remove it.
- If the host tab reloads, it rejoins the same game.

## Between questions
Reveal, then **Show scores** for the full scoreboard, then the next pair.

## How scoring works
- Correct: 100 (200 on the last pair of a round), plus up to 50 for speed, plus a streak bonus from 3 in a row.
- Double or Nothing: right doubles your points; wrong loses up to 100 (200 on the last pair).
- Prize Drop after each round: pick a column, the chip bounces. 2/3 correct in the round doubles it.

## Changing prices
Edit `game-data.json`. The higher price wins automatically. Never give a pair two equal prices.

QR generation in `vendor/` is from qrcode-terminal (Apache 2.0) / QRCode for JavaScript (MIT).
