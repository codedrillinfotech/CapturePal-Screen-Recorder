// Import the latest FFmpeg API
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

// Export the FFmpeg instance and helper functions
const ffmpeg = new FFmpeg();

// Make them available globally for popup-script.js
window.ffmpeg = ffmpeg;
window.ffmpegFetchFile = fetchFile;
window.ffmpegToBlobURL = toBlobURL;
