// Small pictures and short recordings, sized to fit in a Firestore document.
window.OneWallMedia = (() => {
  const IMAGE_MAX_SIDE = 256; // low resolution on purpose
  const IMAGE_MAX_CHARS = 110000;
  const AUDIO_MAX_SECONDS = 20;
  const AUDIO_MAX_CHARS = 390000;
  const PEAK_COUNT = 48;

  async function loadImage(file) {
    if (window.createImageBitmap) {
      try {
        return await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch {
        // fall through to <img>
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function shrinkImage(file) {
    if (!file.type.startsWith("image/")) throw new Error("That file isn't a picture.");
    let source;
    try {
      source = await loadImage(file);
    } catch {
      throw new Error("That picture couldn't be opened. Try a JPEG or PNG.");
    }
    const width = source.width;
    const height = source.height;
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#f7f7f7";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close?.();

    let quality = 0.72;
    let url = canvas.toDataURL("image/jpeg", quality);
    while (url.length > IMAGE_MAX_CHARS && quality > 0.25) {
      quality -= 0.12;
      url = canvas.toDataURL("image/jpeg", quality);
    }
    if (url.length > IMAGE_MAX_CHARS) throw new Error("That picture is too detailed to fit. Try another.");
    return url;
  }

  function pickMime() {
    const candidates = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
    return candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) || "";
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  // Loudest sample in each of PEAK_COUNT slices, scaled 0–100. Drawn as the recording's squiggle.
  async function peaksOf(blob) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContextClass();
    try {
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const samples = buffer.getChannelData(0);
      const size = Math.max(1, Math.floor(samples.length / PEAK_COUNT));
      const peaks = [];
      for (let i = 0; i < PEAK_COUNT; i += 1) {
        let max = 0;
        for (let j = i * size; j < Math.min(samples.length, (i + 1) * size); j += 1) {
          max = Math.max(max, Math.abs(samples[j]));
        }
        peaks.push(max);
      }
      const loudest = Math.max(...peaks) || 1;
      return peaks.map((peak) => Math.max(6, Math.round((peak / loudest) * 100)));
    } finally {
      context.close?.();
    }
  }

  // Starts recording right away. Returns { stop, done }; `done` resolves with { dataUrl, peaks, seconds }.
  async function record({ onTick } = {}) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error("This browser can't record audio.");
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      throw new Error("The microphone wasn't allowed.");
    }
    const mimeType = pickMime();
    const recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 24000 });
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };

    const started = performance.now();
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      if (recorder.state !== "inactive") recorder.stop();
    };
    const timer = setInterval(() => {
      const seconds = (performance.now() - started) / 1000;
      onTick?.(Math.min(seconds, AUDIO_MAX_SECONDS));
      if (seconds >= AUDIO_MAX_SECONDS) stop();
    }, 100);

    const done = new Promise((resolve, reject) => {
      recorder.onerror = (event) => reject(event.error || new Error("Recording failed."));
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        try {
          const seconds = (performance.now() - started) / 1000;
          if (seconds < 0.6) throw new Error("That was too short to keep.");
          const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl.length > AUDIO_MAX_CHARS) throw new Error("That recording is too large to post. Try a shorter one.");
          const peaks = await peaksOf(blob).catch(() => []);
          resolve({ dataUrl, peaks, seconds: Math.min(seconds, AUDIO_MAX_SECONDS) });
        } catch (error) {
          reject(error);
        }
      };
    });

    recorder.start(250);
    return { stop, done };
  }

  return { shrinkImage, record, AUDIO_MAX_SECONDS };
})();
