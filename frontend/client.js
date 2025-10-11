// --- ‼️ CONFIGURATION: EDIT THESE THREE VALUES ‼️ ---
const REGISTRY_CONTRACT_ADDRESS = "0xAB9Ca29fAcb7BE8F1a6E043e9856083c9F3F6174";
const BASE_SEPOLIA_RPC_URL = "https://base-sepolia.drpc.org";
const IMAGE_CID = "A5DuP0aKnSpePJ-7jOzSeSfhgJIafNWpyy5t-wY7uac"; // The CID of a .png file you have on Walrus

// --- APPLICATION LOGIC ---
const contractABI = ["function getActiveNodes() view returns (string[])"];

// DOM Elements
const statusEl = document.getElementById('status');
const statusTextEl = document.getElementById('statusText');
const statusDotEl = document.getElementById('statusDot');
const loadButton = document.getElementById('loadButton');
const imageEl = document.getElementById('warpImage');
const resultSection = document.getElementById('resultSection');
const nodeRaceContainer = document.getElementById('nodeRaceContainer');
const progressFill = document.getElementById('progressFill');
const nodeCountEl = document.getElementById('nodeCount');
const bestLatencyEl = document.getElementById('bestLatency');
const chainStatusEl = document.getElementById('chainStatus');
const contractAddressEl = document.getElementById('contractAddress');
const nodeUrlEl = document.getElementById('nodeUrl');

// Upload Elements
const uploadZone = document.getElementById('uploadZone');
const fileInput = document.getElementById('fileInput');
const browseButton = document.getElementById('browseButton');
const uploadPreview = document.getElementById('uploadPreview');
const previewImage = document.getElementById('previewImage');
const fileName = document.getElementById('fileName');
const fileSize = document.getElementById('fileSize');
const uploadProgress = document.getElementById('uploadProgress');
const uploadProgressFill = document.getElementById('uploadProgressFill');
const uploadStatus = document.getElementById('uploadStatus');
const uploadResult = document.getElementById('uploadResult');
const blobIdEl = document.getElementById('blobId');
const copyBlobId = document.getElementById('copyBlobId');
const loadUploadedImage = document.getElementById('loadUploadedImage');
const uploadAnother = document.getElementById('uploadAnother');

let fastestNodeUrl = null;
let nodeResults = [];
let selectedFile = null;
let uploadedBlobId = null;

// Display contract address
contractAddressEl.textContent = REGISTRY_CONTRACT_ADDRESS;

// Update status with animation
function updateStatus(message, type = 'info') {
    statusEl.innerText = message;
    statusTextEl.innerText = message;

    statusDotEl.classList.remove('active', 'error');
    if (type === 'success') {
        statusDotEl.classList.add('active');
    } else if (type === 'error') {
        statusDotEl.classList.add('error');
    }
}

// Update progress bar
function updateProgress(percent) {
    progressFill.style.width = `${percent}%`;
}

// Create node visualization
function createNodeCard(url, index) {
    const nodeItem = document.createElement('div');
    nodeItem.className = 'node-item';
    nodeItem.id = `node-${index}`;
    nodeItem.innerHTML = `
        <div class="node-icon">🌐</div>
        <div class="node-info">
            <div class="node-url-text">${url}</div>
        </div>
        <div class="node-latency loading">Testing...</div>
    `;
    return nodeItem;
}

// Update node card with latency
function updateNodeCard(index, latency, isFastest = false) {
    const nodeItem = document.getElementById(`node-${index}`);
    if (!nodeItem) return;

    const latencyEl = nodeItem.querySelector('.node-latency');

    if (latency === Infinity) {
        latencyEl.textContent = 'Offline';
        latencyEl.style.color = '#ff4757';
        nodeItem.style.opacity = '0.5';
    } else {
        latencyEl.textContent = `${latency.toFixed(0)}ms`;
        latencyEl.classList.remove('loading');

        if (isFastest) {
            nodeItem.classList.add('fastest');
            nodeItem.querySelector('.node-icon').textContent = '⚡';
        }
    }
}

// Animate number counting
function animateNumber(element, target, suffix = '') {
    const duration = 1000;
    const start = 0;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const current = Math.floor(progress * target);
        element.textContent = current + suffix;

        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }

    requestAnimationFrame(update);
}

async function findFastestNode() {
    try {
        // Phase 1: Connect to blockchain
        updateStatus("Connecting to Base Sepolia network...", 'info');
        updateProgress(10);
        chainStatusEl.textContent = 'Connecting...';

        const provider = new ethers.providers.JsonRpcProvider(BASE_SEPOLIA_RPC_URL);
        const registryContract = new ethers.Contract(REGISTRY_CONTRACT_ADDRESS, contractABI, provider);

        // Phase 2: Fetch nodes
        updateStatus("Querying smart contract for active nodes...", 'info');
        updateProgress(25);

        let nodeUrls;
        try {
            nodeUrls = await registryContract.getActiveNodes();
            chainStatusEl.textContent = 'Connected';
        } catch (error) {
            updateStatus("Error: Could not connect to the smart contract", 'error');
            chainStatusEl.textContent = 'Error';
            console.error(error);
            return;
        }

        if (nodeUrls.length === 0) {
            updateStatus("No active nodes found in the registry", 'error');
            nodeCountEl.textContent = '0';
            return;
        }

        // Update node count with animation
        animateNumber(nodeCountEl, nodeUrls.length);

        // Phase 3: Create node cards
        updateStatus(`Found ${nodeUrls.length} nodes. Initiating speed test...`, 'info');
        updateProgress(40);

        nodeRaceContainer.innerHTML = '';
        nodeUrls.forEach((url, index) => {
            const card = createNodeCard(url, index);
            nodeRaceContainer.appendChild(card);
        });

        // Phase 4: Race nodes
        updateStatus(`Racing ${nodeUrls.length} nodes to find the fastest...`, 'info');
        updateProgress(60);

        const promises = nodeUrls.map(async (url, index) => {
            const startTime = performance.now();
            try {
                await fetch(url, { method: 'HEAD', mode: 'cors', cache: 'no-cache' });
                const latency = performance.now() - startTime;
                updateNodeCard(index, latency);
                return { url, latency, index };
            } catch (e) {
                updateNodeCard(index, Infinity);
                return { url, latency: Infinity, index };
            }
        });

        nodeResults = await Promise.all(promises);

        // Sort by latency
        nodeResults.sort((a, b) => a.latency - b.latency);
        const fastest = nodeResults[0];

        if (fastest.latency === Infinity) {
            updateStatus("Error: Could not connect to any registered nodes", 'error');
            bestLatencyEl.textContent = 'N/A';
            return;
        }

        // Phase 5: Success
        updateProgress(100);
        fastestNodeUrl = fastest.url;

        // Highlight fastest node
        updateNodeCard(fastest.index, fastest.latency, true);

        // Update stats
        animateNumber(bestLatencyEl, fastest.latency, 'ms');

        updateStatus(`Ready! Fastest node: ${fastest.url} (${fastest.latency.toFixed(0)}ms)`, 'success');
        loadButton.disabled = false;

        // Add success animation
        loadButton.style.animation = 'pulse 2s ease-in-out infinite';

    } catch (error) {
        updateStatus(`Unexpected error: ${error.message}`, 'error');
        console.error(error);
    }
}

// Load button handler
loadButton.addEventListener('click', async () => {
    if (fastestNodeUrl) {
        updateStatus("Loading content from fastest node...", 'info');
        loadButton.disabled = true;

        const imageUrl = `${fastestNodeUrl}/${IMAGE_CID}`;

        // Show loading state
        imageEl.style.opacity = '0';
        resultSection.style.display = 'block';

        // Load image
        imageEl.onload = () => {
            imageEl.style.transition = 'opacity 0.5s ease';
            imageEl.style.opacity = '1';
            updateStatus("Content loaded successfully!", 'success');
            nodeUrlEl.textContent = fastestNodeUrl;
        };

        imageEl.onerror = () => {
            updateStatus("Error loading content from node", 'error');
            loadButton.disabled = false;
        };

        imageEl.src = imageUrl;
    }
});

// Add keyboard shortcut
document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !loadButton.disabled) {
        loadButton.click();
    }
});

// Add visual feedback for stats
setInterval(() => {
    if (fastestNodeUrl && nodeResults.length > 0) {
        const avgLatency = nodeResults
            .filter(n => n.latency !== Infinity)
            .reduce((sum, n) => sum + n.latency, 0) / nodeResults.filter(n => n.latency !== Infinity).length;

        // Could display average latency or other metrics
    }
}, 5000);

// ==================== UPLOAD FUNCTIONALITY ====================

// File size formatter
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// Handle file selection
function handleFileSelect(file) {
    if (!file || !file.type.startsWith('image/')) {
        alert('Please select an image file');
        return;
    }

    selectedFile = file;

    // Show preview
    const reader = new FileReader();
    reader.onload = (e) => {
        previewImage.src = e.target.result;
        fileName.textContent = file.name;
        fileSize.textContent = formatFileSize(file.size);

        uploadZone.querySelector('.upload-content').style.display = 'none';
        uploadPreview.style.display = 'block';
    };
    reader.readAsDataURL(file);

    // Auto-upload
    setTimeout(() => uploadFile(), 500);
}

// Upload file to server
async function uploadFile() {
    if (!selectedFile) return;

    const formData = new FormData();
    formData.append('image', selectedFile);

    // Show progress
    uploadProgress.style.display = 'block';
    uploadResult.style.display = 'none';
    uploadStatus.textContent = 'Uploading to Walrus network...';
    uploadProgressFill.style.width = '30%';

    try {
        // Use the fastest node if available, otherwise use localhost
    // Default to the publicly accessible ngrok URL when no fastest node is known
    const DEFAULT_BACKEND = 'https://yttric-socorro-maniacally.ngrok-free.dev';
    const uploadUrl = fastestNodeUrl ? `${fastestNodeUrl}/upload` : `${DEFAULT_BACKEND}/upload`;

        const response = await fetch(uploadUrl, {
            method: 'POST',
            body: formData
        });

        uploadProgressFill.style.width = '70%';
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Upload failed');
        }

        uploadProgressFill.style.width = '100%';
        uploadStatus.textContent = 'Upload complete!';

        // Show result
        setTimeout(() => {
            uploadProgress.style.display = 'none';
            uploadResult.style.display = 'block';
            uploadedBlobId = data.blobId;
            blobIdEl.textContent = data.blobId;
        }, 500);

    } catch (error) {
        console.error('Upload error:', error);
        uploadStatus.textContent = `Error: ${error.message}`;
        uploadProgressFill.style.width = '0%';

        setTimeout(() => {
            uploadProgress.style.display = 'none';
            alert(`Upload failed: ${error.message}`);
            resetUpload();
        }, 2000);
    }
}

// Reset upload form
function resetUpload() {
    selectedFile = null;
    uploadedBlobId = null;
    fileInput.value = '';
    uploadZone.querySelector('.upload-content').style.display = 'flex';
    uploadPreview.style.display = 'none';
    uploadProgress.style.display = 'none';
    uploadResult.style.display = 'none';
}

// Event Listeners for Upload

// Browse button
browseButton.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
});

// File input change
fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFileSelect(e.target.files[0]);
    }
});

// Click upload zone to browse
uploadZone.addEventListener('click', () => {
    if (uploadPreview.style.display !== 'block') {
        fileInput.click();
    }
});

// Drag and drop
uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
});

uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('dragover');
});

uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');

    if (e.dataTransfer.files.length > 0) {
        handleFileSelect(e.dataTransfer.files[0]);
    }
});

// Copy blob ID
copyBlobId.addEventListener('click', () => {
    navigator.clipboard.writeText(uploadedBlobId).then(() => {
        const originalText = copyBlobId.innerHTML;
        copyBlobId.innerHTML = '<span>✅</span>';
        setTimeout(() => {
            copyBlobId.innerHTML = originalText;
        }, 2000);
    });
});

// Load uploaded image in dCDN viewer
loadUploadedImage.addEventListener('click', () => {
    if (uploadedBlobId && fastestNodeUrl) {
        // Update the CID constant temporarily for demo
        const imageUrl = `${fastestNodeUrl}/${uploadedBlobId}`;

        imageEl.style.opacity = '0';
        resultSection.style.display = 'block';

        imageEl.onload = () => {
            imageEl.style.transition = 'opacity 0.5s ease';
            imageEl.style.opacity = '1';
            updateStatus("Uploaded content loaded from dCDN!", 'success');
            nodeUrlEl.textContent = fastestNodeUrl;

            // Scroll to result
            resultSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
        };

        imageEl.src = imageUrl;
    }
});

// Upload another
uploadAnother.addEventListener('click', () => {
    resetUpload();
});

// ==================== END UPLOAD FUNCTIONALITY ====================

// Initialize
console.log('%cWalrus-Warp dCDN', 'font-size: 24px; font-weight: bold; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent;');
console.log('Contract:', REGISTRY_CONTRACT_ADDRESS);
console.log('Network: Base Sepolia');

// Run the discovery process when the page loads
findFastestNode();