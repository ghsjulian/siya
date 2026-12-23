// Browser er recording (webm/mp4) -> WAV (16kHz, mono). Gemini WAV bujhe.
export const toWav = async (blob: Blob): Promise<ArrayBuffer> => {
  const rate = 16000; // kotha bojhar jonno 16kHz jothesto
  const decoder = new AudioContext(); // recording kholar jonno
  const audio = await decoder.decodeAudioData(await blob.arrayBuffer()); // compressed -> sample
  await decoder.close(); // kaj sesh

  const offline = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate); // mono, 16kHz
  const source = offline.createBufferSource(); // audio bajanor source
  source.buffer = audio;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0); // notun rate e sample

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2)); // 44 byte header + data
  const text = (at: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); // WAV file er porichoy
  view.setUint32(4, 36 + samples.length * 2, true); // file size
  text(8, "WAVE");
  text(12, "fmt "); // format ongsho
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true); // sample rate
  view.setUint32(28, rate * 2, true); // byte per second
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); // 16-bit
  text(36, "data");
  view.setUint32(40, samples.length * 2, true); // data size
  samples.forEach((s, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true),
  );
  return view.buffer;
};
