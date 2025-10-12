const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const multer = require('multer');

const PORT = process.env.PORT || 3000;
// Base URL used in responses (cacheUrl, logs). Prefer setting BASE_URL in env when exposing via a tunnel.
const BASE_URL = process.env.BASE_URL || 'https://yttric-socorro-maniacally.ngrok-free.dev';
const CACHE_DIR = path.join(__dirname, 'cache');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const WALRUS_CONTEXT = 'testnet';

const app = express();
// Allow requests from any origin (suitable for public frontend on Vercel). If you ever
// want to restrict to specific origins, set origin accordingly or use an environment
// variable to provide allowed origins.
const corsOptions = {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));
app.use(express.json());

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${file.originalname}`;
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);

        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only image files are allowed!'));
        }
    }
});

// Create directories if they don't exist
if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR);
    console.log(`Created cache directory at ${CACHE_DIR}`);
}

if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR);
    console.log(`Created upload directory at ${UPLOAD_DIR}`);
}

// Health check endpoint
app.get('/', (req, res) => {
    res.json({
        status: "Walrus-Warp node is online!",
        timestamp: new Date().toISOString()
    });
});

// Walrus direct endpoint - fetches from public aggregator for comparison
app.get('/walrus-direct/:cid', async (req, res) => {
    const cid = req.params.cid;

    if (!cid) {
        return res.status(400).json({ error: 'Blob ID (cid) is required' });
    }

    console.log(`[WALRUS-DIRECT] Fetching blob from public aggregator: ${cid}`);

    const walrusAggregatorUrl = `https://aggregator.walrus-testnet.walrus.space/v1/${cid}`;

    try {
        const https = require('https');
        const http = require('http');

        const protocol = walrusAggregatorUrl.startsWith('https') ? https : http;

        protocol.get(walrusAggregatorUrl, (walrusRes) => {
            if (walrusRes.statusCode !== 200) {
                console.error(`[WALRUS-DIRECT] Failed with status: ${walrusRes.statusCode}`);
                return res.status(walrusRes.statusCode).json({
                    error: `Walrus aggregator returned status ${walrusRes.statusCode}`
                });
            }

            // Forward the content type
            res.setHeader('Content-Type', walrusRes.headers['content-type'] || 'application/octet-stream');

            // Pipe the response directly to the client
            walrusRes.pipe(res);

            console.log(`[WALRUS-DIRECT] Successfully proxied blob: ${cid}`);
        }).on('error', (error) => {
            console.error(`[WALRUS-DIRECT] Request failed: ${error.message}`);
            if (!res.headersSent) {
                res.status(500).json({
                    error: 'Failed to fetch from Walrus aggregator',
                    details: error.message
                });
            }
        });
    } catch (error) {
        console.error(`[WALRUS-DIRECT] Error: ${error.message}`);
        res.status(500).json({
            error: 'Failed to fetch from Walrus aggregator',
            details: error.message
        });
    }
});

// View endpoint - retrieves blob from Walrus by blob ID
app.get('/view/:cid', (req, res) => {
    const cid = req.params.cid;

    if (!cid) {
        return res.status(400).json({ error: 'Blob ID (cid) is required' });
    }

    console.log(`[VIEW] Fetching blob from Walrus: ${cid}`);

    // Check if file already exists in cache
    const cachedFilePath = path.join(CACHE_DIR, `${cid}.png`);
    if (fs.existsSync(cachedFilePath)) {
        console.log(`[VIEW] Serving from cache: ${cid}`);
        return res.sendFile(cachedFilePath);
    }

    // File path where Walrus will save the downloaded blob
    const filePath = path.join(CACHE_DIR, `${cid}.png`);

    // Execute Walrus CLI to read the blob
    const cmd = `/home/rootp1/.local/bin/walrus read ${cid} --context ${WALRUS_CONTEXT} --out "${filePath}"`;

    console.log(`[VIEW] Executing: ${cmd}`);

    exec(cmd, (error, stdout, stderr) => {
        if (stdout) console.log(`[WALRUS READ] ${stdout}`);
        if (stderr) console.error(`[WALRUS READ ERROR] ${stderr}`);

        if (error) {
            console.error(`[VIEW FAILED] ${error.message}`);
            return res.status(500).json({
                error: 'Failed to fetch blob from Walrus',
                details: stderr || error.message
            });
        }

        // Check if the file was created successfully
        if (!fs.existsSync(filePath)) {
            console.error(`[VIEW FAILED] File not created at ${filePath}`);
            return res.status(500).json({
                error: 'Blob fetched but file not found',
                details: 'The Walrus read command completed but no file was created'
            });
        }

        console.log(`[VIEW SUCCESS] Blob fetched and cached: ${cid}`);

        // Send the file to the client
        res.sendFile(filePath, (sendErr) => {
            if (sendErr) {
                console.error(`[VIEW] Error sending file: ${sendErr.message}`);
                if (!res.headersSent) {
                    res.status(500).json({ error: 'Failed to send file' });
                }
            }
        });
    });
});

// Upload endpoint - stores image to Walrus and returns blob ID
app.post('/upload', upload.single('image'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const filePath = req.file.path;
    console.log(`[UPLOAD] Received file: ${req.file.originalname}, storing to Walrus...`);

    // Execute Walrus CLI to store the image
    const cmd = `/home/rootp1/.local/bin/walrus store "${filePath}" --epochs 1 --deletable --context ${WALRUS_CONTEXT}`;

    exec(cmd, (error, stdout, stderr) => {
        if (stdout) console.log(`[WALRUS UPLOAD] ${stdout}`);
        if (stderr) console.error(`[WALRUS UPLOAD ERROR] ${stderr}`);

        if (error) {
            console.error(`[UPLOAD FAILED] ${error.message}`);
            return res.status(500).json({
                error: 'Failed to upload to Walrus',
                details: stderr || error.message
            });
        }

        // Parse the blob ID from Walrus CLI output
        // The output typically contains: "Blob ID: <blob_id>"
        const blobIdMatch = stdout.match(/Blob ID[:\s]+([A-Za-z0-9_-]+)/i) ||
                           stdout.match(/blob[:\s]+([A-Za-z0-9_-]+)/i) ||
                           stdout.match(/([A-Za-z0-9_-]{43,})/); // Match base64-like strings

        if (blobIdMatch && blobIdMatch[1]) {
            const blobId = blobIdMatch[1];
            console.log(`[UPLOAD SUCCESS] Blob ID: ${blobId}`);

            // Automatically cache the file locally
            const cacheFilePath = path.join(CACHE_DIR, `${blobId}.png`);

            // Copy file into cache before removing the temp upload file to avoid races.
            fs.copyFile(filePath, cacheFilePath, (copyErr) => {
                if (copyErr) {
                    console.log(`[CACHE] Could not pre-cache uploaded file: ${copyErr.message}`);
                } else {
                    console.log(`[CACHE] Pre-cached uploaded file to ${cacheFilePath}`);
                }

                // Clean up uploaded temp file after attempting to cache
                fs.unlink(filePath, (unlinkErr) => {
                    if (unlinkErr) console.error(`[CLEANUP] Failed to delete temp file: ${unlinkErr}`);
                });
            });

            return res.json({
                success: true,
                blobId: blobId,
                message: 'File uploaded to Walrus successfully',
                cacheUrl: `${BASE_URL}/${blobId}`
            });
        } else {
            console.error(`[PARSE ERROR] Could not extract blob ID from output`);
            return res.status(500).json({
                error: 'Upload may have succeeded but could not parse blob ID',
                output: stdout
            });
        }
    });
});


app.listen(PORT, () => {
    console.log(`Walrus-Warp node listening on http://localhost:${PORT}`);
    console.log(`Responses will advertise cache URLs using: ${BASE_URL}`);
});
