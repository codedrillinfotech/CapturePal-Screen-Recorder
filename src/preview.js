// @ts-check

// Wait for the DOM to be fully loaded
document.addEventListener('DOMContentLoaded', async () => {
  // Type-safe element getters with type assertion
  const getElement = (id, type) => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Element with id '${id}' not found`);
    if (type && !(el instanceof type)) {
      throw new Error(`Element with id '${id}' is not of type ${type.name}`);
    }
    return el;
  };

  // Get elements with type assertions
  const video = /** @type {HTMLVideoElement} */ (document.getElementById('previewVideo'));
  const playPauseBtn = /** @type {HTMLButtonElement} */ (document.getElementById('playPauseBtn'));
  const downloadBtn = /** @type {HTMLAnchorElement} */ (document.getElementById('downloadBtn'));
  const backBtn = /** @type {HTMLButtonElement} */ (document.getElementById('backBtn'));
  const statusEl = document.getElementById('status');
  const formatEl = document.getElementById('format');
  const fileSizeEl = document.getElementById('fileSize');

  // Validate elements
  if (!video || !playPauseBtn || !downloadBtn || !backBtn || !statusEl || !formatEl || !fileSizeEl) {
    console.error('One or more required elements not found');
    return;
  }

  // Get recording data from URL parameters
  const urlParams = new URLSearchParams(window.location.search);
  const videoUrl = urlParams.get('videoUrl');
  const format = urlParams.get('format') || 'WebM';
  const fileName = `recording-${new Date().toISOString().replace(/[:.]/g, '-')}.${format.toLowerCase()}`;

  if (!videoUrl) {
    statusEl.textContent = 'Error: No video data found';
    statusEl.style.color = 'red';
    return;
  }

  // Set video source
  video.src = videoUrl;
  formatEl.textContent = format.toUpperCase();
  
  // Fetch file size
  try {
    const response = await fetch(videoUrl);
    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      const sizeInMB = (parseInt(contentLength, 10) / (1024 * 1024)).toFixed(2);
      fileSizeEl.textContent = `${sizeInMB} MB`;
    } else {
      fileSizeEl.textContent = 'Unknown';
    }
  } catch (error) {
    console.error('Error fetching video size:', error);
    fileSizeEl.textContent = 'Unknown';
  }

  // Set up play/pause button
  playPauseBtn.addEventListener('click', () => {
    if (video.paused) {
      video.play();
      playPauseBtn.textContent = 'Pause';
    } else {
      video.pause();
      playPauseBtn.textContent = 'Play';
    }
  });

  // Set up download button
  downloadBtn.href = videoUrl;
  downloadBtn.download = fileName;
  downloadBtn.textContent = `Download ${format.toUpperCase()}`;

  // Set up back button
  backBtn.addEventListener('click', () => {
    window.close();
  });

  // Update status when video is ready
  video.addEventListener('loadeddata', () => {
    statusEl.textContent = 'Ready to play';
    statusEl.style.color = 'green';
  });

  video.addEventListener('error', () => {
    statusEl.textContent = 'Error loading video';
    statusEl.style.color = 'red';
  });

  // Update play/pause button text based on video state
  video.addEventListener('play', () => {
    playPauseBtn.textContent = 'Pause';
  });

  video.addEventListener('pause', () => {
    playPauseBtn.textContent = 'Play';
  });
});
