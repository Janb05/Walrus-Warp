// Import necessary modules
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

// Initialize the Express app
const app = express();
const PORT = 3000;

// Enable CORS for all routes - this is crucial for the frontend to work later
app.use(cors());

// Define constants
const WALRUS_GATEWAY = 'https://gateway.walrus.cool/ipfs/';
const CACHE_DIR = path.join(__dirname, 'cache');

// Create the cache directory if it doesn't exist
if (!fs.existsSync(CACHE_DIR)){
    fs.mkdirSync(CACHE_DIR);
    console.log(`Created cache directory at ${CACHE_DIR}`);
}

// A simple root endpoint to check if the server is running
app.get('/', (req, res) => {
  res.json({ status: "Walrus-Warp node is online!", timestamp: new Date().toISOString() });
});

// Start the server
app.listen(PORT, () => {
  console.log(`Walrus-Warp node listening on http://localhost:${PORT}`);
});