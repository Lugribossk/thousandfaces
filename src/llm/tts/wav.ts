// Reading and writing 16-bit PCM WAV files, which is what the speech servers take as a voice sample and give back as
// speech. Conversion from other formats goes through Web Audio, so it only works in the renderer.

/** What the clips are stored at: the rate OmniVoice itself works at, which keeps a clip under a megabyte. */
const sampleRate = 24000;

/** Longer clips take context away from the text being spoken, and the servers cap the request size. */
export const maxSampleSeconds = 60;

const encoder = new TextEncoder();

const writeTag = (view: DataView, offset: number, tag: string): void => {
    encoder.encodeInto(tag, new Uint8Array(view.buffer, offset, 4));
};

/** A mono 16-bit WAV file from samples in the -1 to 1 range. */
export const encodeWav16 = (samples: Float32Array, rate: number): Uint8Array => {
    const dataBytes = samples.length * 2;
    const bytes = new Uint8Array(44 + dataBytes);
    const view = new DataView(bytes.buffer);
    writeTag(view, 0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeTag(view, 8, "WAVE");
    writeTag(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    // PCM, one channel.
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeTag(view, 36, "data");
    view.setUint32(40, dataBytes, true);
    for (let i = 0; i < samples.length; i++) {
        const clamped = Math.max(-1, Math.min(1, samples[i]!));
        view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    }
    return bytes;
};

/**
 * Any audio file Chromium can decode as a mono 16-bit WAV at the sample rate above, mixed down and resampled by an
 * offline audio context. Rejects for files that are not audio and clips longer than the cap.
 */
export const toVoiceSampleWav = async (file: Uint8Array): Promise<{wav: Uint8Array; durationSeconds: number}> => {
    const decoded = await new OfflineAudioContext(1, 1, sampleRate).decodeAudioData(file.slice().buffer);
    if (decoded.duration > maxSampleSeconds) {
        throw new Error(
            `The clip is ${Math.round(decoded.duration)} seconds, at most ${maxSampleSeconds} are allowed.`
        );
    }
    const context = new OfflineAudioContext(1, Math.ceil(decoded.duration * sampleRate), sampleRate);
    const source = context.createBufferSource();
    source.buffer = decoded;
    // A stereo buffer into a mono destination mixes down on its own.
    source.connect(context.destination);
    source.start();
    const rendered = await context.startRendering();
    return {wav: encodeWav16(rendered.getChannelData(0), sampleRate), durationSeconds: rendered.duration};
};
