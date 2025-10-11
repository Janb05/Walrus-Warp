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

// Serve blobs by CID
// Serve blobs by CID
app.get('/:cid', async (req, res) => {
    const { cid } = req.params;

    // NOTE: We're ignoring the .png extension here as per your request
    const filePath = path.join(CACHE_DIR, `${cid}.png`);

    // Serve from cache if available
    if (fs.existsSync(filePath)) {
        console.log(`[CACHE HIT] Serving ${cid} from local cache.`);
        return res.sendFile(filePath);
    }

    console.log(`[CACHE MISS] Running Walrus CLI to fetch ${cid}...`);

    const cmd = `/home/rootp1/.local/bin/walrus read ${cid} --context ${WALRUS_CONTEXT} --out "${filePath}"`;

    exec(cmd, (error, stdout, stderr) => {
        if (stdout) console.log(`[WALRUS] ${stdout}`);
        if (stderr) console.error(`[WALRUS ERROR] ${stderr}`);

        // --- NEW, SMARTER ERROR HANDLING ---
        if (error) {
            // Check if the error is because the file doesn't exist on the network
            if (stderr && stderr.toLowerCase().includes('not found')) {
                console.error(`[404 NOT FOUND] CID ${cid} does not exist on the Walrus network.`);
                return res.status(404).json({ error: `CID not found: ${cid}` });
            }

            // For all other errors, it's a server-side problem
            console.error(`[CACHE FAILED] Could not retrieve ${cid}: ${error.message}`);
            return res.status(500).json({ error: `Failed to retrieve CID: ${cid}` });
        }
        // --- END OF NEW LOGIC ---

        if (fs.existsSync(filePath)) {
            console.log(`[CACHE STORED] Successfully fetched and cached ${cid}.`);
            return res.sendFile(filePath);
        } else {
            console.error(`[CACHE FAILED] File not found after CLI reported success: ${cid}`);
            return res.status(500).json({ error: `Failed to retrieve CID after download: ${cid}` });
        }
    });
});

app.listen(PORT, () => {
    console.log(`Walrus-Warp node listening on http://localhost:${PORT}`);
    console.log(`Responses will advertise cache URLs using: ${BASE_URL}`);
});
