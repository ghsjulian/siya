import fs from "node:fs";
import path from "node:path";

export interface WavOptions {
    sampleRate?: number;
    numChannels?: number;
    bitsPerSample?: number;
}

export function createWavHeader(
    dataByteLength: number,
    { sampleRate = 24000, numChannels = 1, bitsPerSample = 16 }: WavOptions = {}
): Buffer {
    const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const header = Buffer.alloc(44);

    header.write("RIFF", 0);
    header.writeUInt32LE(36 + dataByteLength, 4);
    header.write("WAVE", 8);
    header.write("fmt ", 12);
    header.writeUInt32LE(16, 16); // PCM chunk size
    header.writeUInt16LE(1, 20); // PCM format
    header.writeUInt16LE(numChannels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write("data", 36);
    header.writeUInt32LE(dataByteLength, 40);

    return header;
}

export class WavFileWriter {
    private stream: fs.WriteStream;
    private dataBytes = 0;
    private closed = false;

    constructor(
        public readonly filePath: string,
        private readonly options: WavOptions = {
            sampleRate: 24000,
            numChannels: 1,
            bitsPerSample: 16,
        }
    ) {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        this.stream = fs.createWriteStream(filePath);
        this.stream.write(createWavHeader(0, this.options));
    }

    writePcm(pcm: Buffer): void {
        if (this.closed || pcm.length === 0) return;
        this.dataBytes += pcm.length;
        this.stream.write(pcm);
    }

    async close(): Promise<string> {
        if (this.closed) return this.filePath;
        this.closed = true;

        await new Promise<void>((resolve, reject) => {
            this.stream.end(() => resolve());
            this.stream.on("error", reject);
        });

        // Patch RIFF chunk size (offset 4) and data chunk size (offset 40)
        const fd = await fs.promises.open(this.filePath, "r+");
        try {
            const riffSize = Buffer.alloc(4);
            riffSize.writeUInt32LE(36 + this.dataBytes, 0);
            await fd.write(riffSize, 0, 4, 4);

            const dataSize = Buffer.alloc(4);
            dataSize.writeUInt32LE(this.dataBytes, 0);
            await fd.write(dataSize, 0, 4, 40);
        } finally {
            await fd.close();
        }

        return this.filePath;
    }
}