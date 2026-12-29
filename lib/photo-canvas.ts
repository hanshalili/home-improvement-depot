/** Makes a photo from a phone small enough to send. Drawing it again also removes the place and time saved inside it. */
export async function photoCanvas(file: File, edge: number): Promise<HTMLCanvasElement> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error("This photo could not be read. Try a JPEG or PNG."); });
  const scale = Math.min(1, edge / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas;
}
