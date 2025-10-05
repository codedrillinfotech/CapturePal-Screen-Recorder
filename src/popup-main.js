// Global FFmpeg instance and helper
let ffmpeg = null;
let fetchFile = null;

// Recording state
const recordingState = {
  isRecording: false,
  mediaRecorder: null,
  recordedChunks: [],
  recordedBlob: null,
  stream: null,
  audioSource: 'none' // 'none', 'mic', or 'system'
};

// Helper function to format file size
const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// Initialize the popup
document.addEventListener('DOMContentLoaded', async () => {
  // Get DOM elements
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const convertBtn = document.getElementById('convertBtn');
  const downloadWebM = document.getElementById('downloadWebM');
  const downloadMP4 = document.getElementById('downloadMP4');
  const progressEl = document.getElementById('progress');
  const logEl = document.getElementById('log');
  const statusEl = document.getElementById('status');
  const audioSourceRadios = document.querySelectorAll('input[name="audioSource"]');

  // Update status message
  const updateStatus = (message) => {
    if (statusEl) {
      statusEl.textContent = `Status: ${message}`;
    }
  };

  // Log message to the log area
  const log = (message) => {
    if (logEl) {
      const timestamp = new Date().toLocaleTimeString();
      const logEntry = document.createElement('div');
      logEntry.textContent = `[${timestamp}] ${message}`;
      logEl.prepend(logEntry);
    }
  };

  // Initialize FFmpeg
  const initializeFFmpeg = async () => {
    try {
      if (!window.FFmpeg) {
        throw new Error('FFmpeg not loaded');
      }

      // Create FFmpeg instance
      ffmpeg = window.FFmpeg.createFFmpeg({
        log: true,
        corePath: chrome.runtime.getURL('ffmpeg/ffmpeg-core.js'),
        wasmPath: chrome.runtime.getURL('ffmpeg/ffmpeg-core.wasm'),
        workerPath: chrome.runtime.getURL('ffmpeg/ffmpeg.worker.js')
      });

      // Load FFmpeg
      if (!ffmpeg.isLoaded()) {
        log('Loading FFmpeg...');
        await ffmpeg.load();
        fetchFile = ffmpeg.FS('readFile');
        log('FFmpeg loaded successfully');
      }

      return true;
    } catch (error) {
      console.error('FFmpeg initialization error:', error);
      log(`Error initializing FFmpeg: ${error.message}`);
      return false;
    }
  };

  // Function to open preview page
  const openPreviewPage = (blobUrl, format) => {
    const size = recordingState.recordedBlob ? recordingState.recordedBlob.size : 0;
    const previewUrl = chrome.runtime.getURL('preview.html') +
      `?videoUrl=${encodeURIComponent(blobUrl)}` +
      `&format=${encodeURIComponent(format)}` +
      `&size=${size}`;
    chrome.tabs.create({ url: previewUrl });
  };

  // Set up audio source change handler
  audioSourceRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.checked) {
        recordingState.audioSource = e.target.value;
        log(`Audio source set to: ${recordingState.audioSource}`);
      }
    });
  });

  // Start recording
  startBtn.addEventListener('click', async () => {
    try {
      updateStatus('Preparing to record...');
      log('Starting recording...');
      log("pankaj");
      log(recordingState);
      // Get the selected audio source
      const audioSource = recordingState.audioSource;
      log(`Selected audio source: ${audioSource}`);

      // First, get microphone access if needed
      let micStream = null;
      if (audioSource === 'mic') {
        try {
          updateStatus('Requesting microphone access...');
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              sampleRate: 44100
            }
          });
          log('Microphone access granted');
        } catch (err) {
          log(`Microphone access denied: ${err.message}`);
          updateStatus('Microphone access required for recording');
          return;
        }
      }

      // Set up screen capture constraints
      const displayConstraints = {
        video: {
          cursor: 'always',
          displaySurface: 'browser'
        },
        audio: false, // We'll handle audio separately
        selfBrowserSurface: 'exclude'
      };

      // Request screen capture
      updateStatus('Select what to record...');
      const stream = await navigator.mediaDevices.getDisplayMedia(displayConstraints);

      // If we have a valid microphone stream, add it to the screen capture stream
      if (micStream) {
        const audioTracks = micStream.getAudioTracks();
        if (audioTracks.length > 0) {
          stream.addTrack(audioTracks[0]);
          log('Added microphone audio to recording');
        }
      }

      // Update recording state
      recordingState.stream = stream;
      recordingState.recordedChunks = [];

      // Set up media recorder
      const mimeType = 'video/webm;codecs=vp9,opus';
      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      recordingState.mediaRecorder = mediaRecorder;

      // Handle data available event
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordingState.recordedChunks.push(event.data);
        }
      };

      // Handle recording stop
      mediaRecorder.onstop = () => {
        log('Recording stopped');
        updateStatus('Processing recording...');

        // Create blob from recorded chunks
        const blob = new Blob(recordingState.recordedChunks, { type: 'video/webm' });
        recordingState.recordedBlob = blob;

        // Create object URL for the blob
        const videoUrl = URL.createObjectURL(blob);

        // Update UI
        downloadWebM.href = videoUrl;
        downloadWebM.style.display = 'inline-block';
        convertBtn.disabled = false;

        // Open preview
        openPreviewPage(videoUrl, 'webm');

        // Stop all tracks in the stream
        if (recordingState.stream) {
          recordingState.stream.getTracks().forEach(track => track.stop());
        }

        updateStatus('Recording complete');
        log(`Recording size: ${formatFileSize(blob.size)}`);
      };

      // Start recording
      mediaRecorder.start(100); // Collect 100ms of data
      recordingState.isRecording = true;
      startBtn.disabled = true;
      stopBtn.disabled = false;
      convertBtn.disabled = true;
      updateStatus('Recording...');
      log('Recording started');

    } catch (error) {
      console.error('Recording error:', error);
      log(`Error: ${error.message}`);
      updateStatus('Error: ' + error.message);

      // Ensure all tracks are stopped on error
      if (recordingState.stream) {
        recordingState.stream.getTracks().forEach(track => track.stop());
      }

      // Reset UI
      startBtn.disabled = false;
      stopBtn.disabled = true;
      recordingState.isRecording = false;
    }
  });

  // Stop recording
  stopBtn.addEventListener('click', () => {
    if (recordingState.isRecording && recordingState.mediaRecorder) {
      recordingState.mediaRecorder.stop();
      recordingState.isRecording = false;
      startBtn.disabled = false;
      stopBtn.disabled = true;
      updateStatus('Processing recording...');
    }
  });

  // Convert to MP4
  convertBtn.addEventListener('click', async () => {
    if (!recordingState.recordedBlob) {
      log('No recording available to convert');
      return;
    }

    try {
      updateStatus('Converting to MP4...');
      log('Starting conversion to MP4...');

      // Initialize FFmpeg if not already done
      if (!ffmpeg) {
        const ffmpegInitialized = await initializeFFmpeg();
        if (!ffmpegInitialized) {
          throw new Error('Failed to initialize FFmpeg');
        }
      }

      // Show progress
      ffmpeg.setProgress(({ ratio }) => {
        const percent = Math.round(ratio * 100);
        if (progressEl) {
          progressEl.textContent = `Converting: ${percent}%`;
          progressEl.style.display = 'block';
        }
      });

      // Read the recorded blob as array buffer
      const arrayBuffer = await recordingState.recordedBlob.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);

      // Write the file to FFmpeg's file system
      ffmpeg.FS('writeFile', 'input.webm', uint8Array);

      // Run FFmpeg command to convert to MP4
      await ffmpeg.run(
        '-i', 'input.webm',
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '23',
        '-c:a', 'aac',
        '-b:a', '128k',
        'output.mp4'
      );

      // Read the result
      const data = ffmpeg.FS('readFile', 'output.mp4');

      // Create a blob from the output
      const mp4Blob = new Blob([data.buffer], { type: 'video/mp4' });
      const mp4Url = URL.createObjectURL(mp4Blob);

      // Update UI
      downloadMP4.href = mp4Url;
      downloadMP4.download = 'recording.mp4';
      downloadMP4.style.display = 'inline-block';

      // Hide progress
      if (progressEl) {
        progressEl.style.display = 'none';
      }

      updateStatus('Conversion complete');
      log(`MP4 size: ${formatFileSize(mp4Blob.size)}`);

      // Open preview
      openPreviewPage(mp4Url, 'mp4');

    } catch (error) {
      console.error('Conversion error:', error);
      log(`Conversion error: ${error.message}`);
      updateStatus('Error during conversion');

      if (progressEl) {
        progressEl.style.display = 'none';
      }
    }
  });

  // Initialize FFmpeg when the popup loads
  initializeFFmpeg().then(initialized => {
    if (initialized) {
      log('FFmpeg is ready');
      updateStatus('Ready to record');
    }
  });

  // Initialize UI state
  startBtn.disabled = false;
  stopBtn.disabled = true;
  convertBtn.disabled = true;
  downloadWebM.style.display = 'none';
  downloadMP4.style.display = 'none';
  if (progressEl) {
    progressEl.style.display = 'none';
  }
  updateStatus('Loading...');
});
