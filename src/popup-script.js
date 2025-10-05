// FFmpeg instance is now globally available from ffmpeg-loader.js
let isFFmpegReady = false;

// Global state to persist across popup opens
let recordingState = {
  isRecording: false,
  mediaRecorder: null,
  recordedChunks: [],
  recordedBlob: null,
  stream: null,
  audioSource: 'mic' // Default audio source
};

// Wait for DOM to be fully loaded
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
  const audioSourceInputs = document.querySelectorAll('input[name="audioSource"]');

  // Log function with timestamp
  function log(message) {
    const timestamp = new Date().toLocaleTimeString();
    logEl.textContent += `[${timestamp}] ${message}\n`;
    logEl.scrollTop = logEl.scrollHeight; // Auto-scroll to bottom
    console.log(`[${timestamp}]`, message);
  }

  // Update status function
  function updateStatus(message) {
    statusEl.textContent = `Status: ${message}`;
    log(`Status: ${message}`);
  }

  // Initialize FFmpeg
  async function initializeFFmpeg() {
    try {
      if (!window.ffmpeg) {
        throw new Error('FFmpeg instance not found');
      }

      updateStatus('Initializing FFmpeg...');

      // Set up progress handler
      window.ffmpeg.on('progress', ({ progress }) => {
        const percent = Math.round(progress * 100);
        progressEl.value = percent;
        updateStatus(`Processing: ${percent}%`);
      });

      // Set up logging
      window.ffmpeg.on('log', ({ message }) => {
        log(`FFmpeg: ${message}`);
      });

      // FFmpeg is already loaded by ffmpeg-loader.js
      isFFmpegReady = true;
      updateStatus('FFmpeg is ready!');
      log('FFmpeg initialized successfully');
      return true;
    } catch (error) {
      const errorMsg = `Failed to initialize FFmpeg: ${error.message}`;
      console.error(errorMsg, error);
      updateStatus('FFmpeg initialization failed');
      log(errorMsg);
      return false;
    }
  }

  // Function to open preview page
  function openPreviewPage(blobUrl, format) {
    const previewUrl = chrome.runtime.getURL('preview.html') +
      `?videoUrl=${encodeURIComponent(blobUrl)}&format=${format}`;
    chrome.tabs.create({ url: previewUrl });
  }

  // Update audio source when changed
  audioSourceInputs.forEach(input => {
    input.addEventListener('change', (e) => {
      recordingState.audioSource = e.target.value;
      log(`Audio source set to: ${e.target.value}`);
    });
  });

  // Check if we're returning to a recording in progress
  chrome.storage.local.get(['isRecording'], (result) => {
    log(`Storage result: ${JSON.stringify(result)}`);
    if (result.isRecording) {
      // If recording was in progress, show stop button
      startBtn.disabled = true;
      stopBtn.disabled = false;
      convertBtn.disabled = true;
      updateStatus('Recording in progress... (click extension icon again to stop)');
    }
  });

  // Start recording
  startBtn.addEventListener('click', async () => {
    log('Starting recording...');
    try {
      updateStatus('Preparing to record...');
      
      // Get the selected audio source
      const audioSource = recordingState.audioSource;
      log(`Selected audio source: ${audioSource}`);

      // First, get microphone access if needed
      let micStream = null;
      if (audioSource === 'mic') {
        try {
          updateStatus('Requesting microphone access...');
          log('Attempting to access microphone...');
          
          // Request microphone access
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              sampleRate: 44100
            },
            video: false
          });
          
          if (!micStream) {
            throw new Error('Could not access microphone. No stream returned.');
          }
          
          log('Microphone access granted');
          updateStatus('Microphone ready');
          
          // Add event listener for when tracks end (e.g., if user revokes permission)
          micStream.getAudioTracks().forEach(track => {
            track.onended = () => {
              log('Microphone access was revoked during recording');
              updateStatus('Microphone access lost!');
              if (recordingState.isRecording) {
                stopBtn.click(); // Stop recording if in progress
              }
            };
          });
          
        } catch (error) {
          console.error('Microphone error:', error);
          log(`Microphone error: ${error.message}`);
          updateStatus('Microphone access failed. Please check permissions.');
          
          // Try to open the Chrome settings page
          try {
            await chrome.tabs.create({
              url: 'chrome://settings/content/microphone'
            });
            log('Opened microphone settings. Please allow access and try again.');
          } catch (e) {
            log('Could not open settings. Please manually check microphone permissions.');
          }
          
          // Reset UI
          startBtn.disabled = false;
          stopBtn.disabled = true;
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
      const displayStream = await navigator.mediaDevices.getDisplayMedia(displayConstraints);

      // If we have a valid microphone stream, add it to the screen capture stream
      if (micStream) {
        const audioTracks = micStream.getAudioTracks();
        if (audioTracks.length > 0) {
          displayStream.addTrack(audioTracks[0]);
          log('Added microphone audio to recording');
        }
      }

      // Update recording state with the combined stream
      recordingState.stream = displayStream;
      recordingState.recordedChunks = [];
      
      // Set up media recorder with the combined stream
      const mimeType = 'video/webm;codecs=vp9,opus';
      recordingState.mediaRecorder = new MediaRecorder(displayStream, { mimeType });
      
      // Set up data available handler
      recordingState.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          recordingState.recordedChunks.push(e.data);
        }
      };
      
      // Set up stop handler
      recordingState.mediaRecorder.onstop = () => {
        log('Recording stopped');
        recordingState.isRecording = false;
        
        try {
          recordingState.recordedBlob = new Blob(recordingState.recordedChunks, { type: 'video/webm' });
          const fileSizeMB = (recordingState.recordedBlob.size / (1024 * 1024)).toFixed(2);
          
          // Create object URL for WebM download
          const webMUrl = URL.createObjectURL(recordingState.recordedBlob);
          downloadWebM.href = webMUrl;
          downloadWebM.style.display = 'inline-block';
          
          // Enable convert button
          convertBtn.disabled = false;
          
          updateStatus(`Recording complete! (${fileSizeMB} MB)`);
          log(`Recording complete! Size: ${fileSizeMB}MB`);
          
          // Clean up
          if (recordingState.stream) {
            recordingState.stream.getTracks().forEach(track => track.stop());
            recordingState.stream = null;
          }
          
          // Update recording state
          chrome.storage.local.set({ isRecording: false });
        } catch (error) {
          console.error('Error processing recording:', error);
          log(`Error processing recording: ${error.message}`);
          updateStatus('Error processing recording');
        }
      };

      // If tab audio is selected, capture the tab's audio separately
      if (recordingState.audioSource === 'tab') {
        try {
          const tab = await new Promise((resolve) => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
              resolve(tabs[0]);
            });
          });

          const tabStream = await new Promise((resolve, reject) => {
            chrome.tabCapture.capture({
              audio: true,
              video: false
            }, (stream) => {
              if (stream) {
                resolve(stream);
              } else {
                reject(new Error('Failed to capture tab audio'));
              }
            });
          });

          // Add the audio track to our stream
          tabStream.getAudioTracks().forEach(track => {
            stream.addTrack(track);
          });
        } catch (error) {
          log(`Warning: Could not capture tab audio: ${error.message}`);
          updateStatus('Warning: Could not capture tab audio. Falling back to system audio.');
        }
      }

      // Store the stream in our state
      recordingState.stream = stream;
      recordingState.recordedChunks = [];
      recordingState.recordedBlob = null;

      // Create media recorder
      recordingState.mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'video/webm;codecs=vp9,opus'
      });

      // Set up data available handler
      recordingState.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          recordingState.recordedChunks.push(e.data);
          log(`Recorded chunk size: ${e.data.size} bytes`);
        }
      };

      // Set up stop handler
      recordingState.mediaRecorder.onstop = () => {
        try {
          recordingState.recordedBlob = new Blob(recordingState.recordedChunks, { type: 'video/webm' });
          const fileSizeMB = (recordingState.recordedBlob.size / (1024 * 1024)).toFixed(2);

          // Create object URL for WebM download
          const webMUrl = URL.createObjectURL(recordingState.recordedBlob);
          downloadWebM.href = webMUrl;
          downloadWebM.style.display = 'inline-block';

          // Enable convert button
          convertBtn.disabled = false;

          updateStatus(`Recording complete! (${fileSizeMB} MB)`);
          log(`Recording complete! Size: ${fileSizeMB}MB`);

          // Clean up
          recordingState.stream.getTracks().forEach(track => track.stop());
          recordingState.stream = null;

          // Update recording state
          chrome.storage.local.set({ isRecording: false });
        } catch (error) {
          log(`Error finalizing recording: ${error.message}`);
          console.error(error);
          updateStatus('Error finalizing recording');
        }
      };

      // Start recording
      recordingState.mediaRecorder.start(100); // Request data every 100ms
      recordingState.isRecording = true;

      // Update UI
      startBtn.disabled = true;
      stopBtn.disabled = false;
      convertBtn.disabled = true;
      downloadWebM.style.display = 'none';
      downloadMP4.style.display = 'none';
      progressEl.value = 0;

      updateStatus('Recording in progress...');
      log('Recording started. Click "Stop Recording" when finished.');

      // Store recording state
      chrome.storage.local.set({ isRecording: true });

    } catch (error) {
      log(`Error starting recording: ${error.message}`);
      console.error(error);
      updateStatus('Failed to start recording');

      // Clean up on error
      if (recordingState.stream) {
        recordingState.stream.getTracks().forEach(track => track.stop());
        recordingState.stream = null;
      }

      // Reset UI
      startBtn.disabled = false;
      stopBtn.disabled = true;
      chrome.storage.local.set({ isRecording: false });
    }
  });

  // Stop recording
  stopBtn.addEventListener('click', () => {
    if (recordingState.mediaRecorder && recordingState.mediaRecorder.state === 'recording') {
      try {
        recordingState.mediaRecorder.stop();
        recordingState.isRecording = false;
        stopBtn.disabled = true;
        startBtn.disabled = false;
        updateStatus('Finalizing recording...');
      } catch (error) {
        log(`Error stopping recording: ${error.message}`);
        console.error(error);
        updateStatus('Error stopping recording');
      }
    }
  });

  // Convert WebM to MP4
  convertBtn.addEventListener('click', async () => {
    try {
      if (!recordingState.recordedBlob) {
        updateStatus('No recording to convert');
        return;
      }

      updateStatus('Converting to MP4...');
      convertBtn.disabled = true;
      progressEl.style.display = 'block';
      progressEl.value = 0;

      // Initialize FFmpeg if not already done
      if (!isFFmpegReady) {
        const initialized = await initializeFFmpeg();
        if (!initialized) return;
      }

      // Convert blob to Uint8Array
      const arrayBuffer = await recordingState.recordedBlob.arrayBuffer();
      const data = new Uint8Array(arrayBuffer);

      // Write the file to FFmpeg's file system
      await window.ffmpeg.writeFile('input.webm', data);

      // Run FFmpeg command to convert to MP4
      await window.ffmpeg.exec([
        '-i', 'input.webm',
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '23',
        '-c:a', 'aac',
        '-b:a', '128k',
        'output.mp4'
      ]);

      // Read the result
      const output = await window.ffmpeg.readFile('output.mp4');
      const mp4Blob = new Blob([output], { type: 'video/mp4' });
      const mp4Url = URL.createObjectURL(mp4Blob);

      // Update UI
      downloadMP4.href = mp4Url;
      downloadMP4.style.display = 'inline-block';
      updateStatus('Conversion complete!');
      progressEl.value = 100;
      log(`MP4 conversion successful! Size: ${(mp4Blob.size / (1024 * 1024)).toFixed(2)}MB`);

      // Clean up
      try {
        await window.ffmpeg.deleteFile('input.webm');
        await window.ffmpeg.deleteFile('output.mp4');
      } catch (cleanupError) {
        console.warn('Error cleaning up FFmpeg files:', cleanupError);
      }
    } catch (error) {
      console.error('Error during conversion:', error);
      log(`Conversion error: ${error.message}`);
      updateStatus('Error during conversion');

      if (progressEl) {
        progressEl.style.display = 'none';
      }
    } finally {
      convertBtn.disabled = false;
    }
  });

  // Initialize FFmpeg when the popup loads
  initializeFFmpeg().then(initialized => {
    if (initialized) {
      log('FFmpeg is ready for use');
    }
  });
});
