// Only the fields entered in the report dialog are exported. Chat messages,
// browser metadata, question data and filenames are never added automatically.
export function reportDocument(message: string, image?: string) {
  const text = message.trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  if (!text) throw Error('Describe the issue first.');
  if (image && !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    throw Error('Invalid attachment.');
  }
  return '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat problem report</title>' +
    '<style>body{font:16px/1.5 system-ui;max-width:48rem;margin:2rem auto;padding:0 1rem}' +
    'p{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%}</style>' +
    '<h1>Chat problem report</h1><p>' + text + '</p>' +
    (image ? '<img alt="Attached image" src="' + image + '">' : '') + '</html>';
}

export async function reportImage(file: File): Promise<string> {
  const png = file.type === 'image/png';
  if (!(png || file.type === 'image/jpeg') || !file.size || file.size > 2500000) {
    throw Error('Choose a JPG or PNG up to 2.5 MB.');
  }
  const signature = png ? [137,80,78,71,13,10,26,10] : [255,216,255];
  const header = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
  if (!signature.every((byte, index) => header[index] === byte)) throw Error('Choose a valid JPG or PNG.');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error('Cannot read the image.'));
    reader.readAsDataURL(file);
  });
  const preview = new Image();
  preview.src = data;
  await preview.decode();
  return data;
}
