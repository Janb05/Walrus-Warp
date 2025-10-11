const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = 3000;
const CACHE_DIR = path.join(__dirname, 'cache');
const WALRUS_CONTEXT = 'testnet';

const app = express();
app.use(cors());

// Create cache directory if it doesn't exist
if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR);
    console.log(`Created cache directory at ${CACHE_DIR}`);
}

// Health check endpoint
app.get('/', (req, res) => {
    res.json({
        status: "Walrus-Warp node is online!",
        timestamp: new Date().toISOString()
    });
});

// Serve blobs by CID
app.get('/:cid', async (req, res) => {
    const { cid } = req.params;

    // Append .png extension for cache filename
    const filePath = path.join(CACHE_DIR, `${cid}.png`);

    // Serve from cache if available
    if (fs.existsSync(filePath)) {
        console.log(`[CACHE HIT] Serving ${cid} from local cache.`);
        return res.sendFile(filePath);
    }

    console.log(`[CACHE MISS] Running Walrus CLI to fetch ${cid}...`);

    // Full path to walrus CLI + automatic output filename
    const cmd = `/home/rootp1/.local/bin/walrus read ${cid} --context ${WALRUS_CONTEXT} --out "${filePath}"`;

    exec(cmd, (error, stdout, stderr) => {
        if (stdout) console.log(`[WALRUS] ${stdout}`);
        if (stderr) console.error(`[WALRUS ERROR] ${stderr}`);

        if (error) {
            console.error(`[CACHE FAILED] Could not retrieve ${cid}: ${error.message}`);
            return res.status(500).json({ error: `Failed to retrieve CID: ${cid}` });
        }

        if (fs.existsSync(filePath)) {
            console.log(`[CACHE STORED] Successfully fetched and cached ${cid}.`);
            return res.sendFile(filePath);
        } else {
            console.error(`[CACHE FAILED] File not found after download: ${cid}`);
            return res.status(500).json({ error: `Failed to retrieve CID: ${cid}` });
        }
    });
});

app.listen(PORT, () => {
    console.log(`Walrus-Warp node listening on http://localhost:${PORT}`);
});
