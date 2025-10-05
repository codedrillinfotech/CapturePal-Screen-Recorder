// Initialize FFmpeg when the script loads
export async function loadFFmpeg() {
  return new Promise(async (resolve, reject) => {
    try {
      if (!window.ffmpeg) {
        throw new Error('FFmpeg instance not found');
      }

      // Set up logging
      window.ffmpeg.on('log', ({ message }) => {
        console.log('FFmpeg:', message);
      });

      // Set up progress handler
      window.ffmpeg.on('progress', ({ progress, time }) => {
        console.log(`FFmpeg progress: ${Math.round(progress * 100)}% at ${time}ms`);
      });

      // Load FFmpeg with the latest API
      await window.ffmpeg.load({
        coreURL: await window.ffmpegToBlobURL(
          'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js',
          'text/javascript'
        ),
        wasmURL: await window.ffmpegToBlobURL(
          'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.wasm',
          'application/wasm'
        ),
        // Optional: Uncomment for multi-threaded version (requires SharedArrayBuffer)
        // workerURL: await window.ffmpegToBlobURL(
        //   'https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.10/dist/umd/ffmpeg-core.worker.js',
        //   'text/javascript'
        // )
      });

      console.log('FFmpeg initialized successfully');
      resolve();
    } catch (error) {
      console.error('Error initializing FFmpeg:', error);
      reject(error);
    }
  });
}

// Check if we're in a browser environment
if (typeof window !== 'undefined') {
  // Initialize when DOM is loaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      loadFFmpeg().catch(console.error);
    });
  } else {
    loadFFmpeg().catch(console.error);
  }
}
