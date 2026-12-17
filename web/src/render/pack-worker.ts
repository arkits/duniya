// Compresses a picture off the main thread, which would stall for it.
onmessage = async ({ data: bitmap }: MessageEvent<ImageBitmap>) => {
  let blob: Blob | null = null;
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close();
    blob = await canvas.convertToBlob();
    canvas.width = canvas.height = 0;
  } catch {
    // Older Safari cannot draw here: the canvas is kept as it is.
  }
  postMessage(blob);
};
