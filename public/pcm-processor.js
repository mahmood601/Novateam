/**
 * pcm-processor.js
 * ────────────────
 * AudioWorkletProcessor يلتقط عينات الصوت (Float32) ويجمعها في حزم بحجم ثابت
 * قبل إرسالها عبر postMessage، بدلاً من ScriptProcessorNode المتقادم.
 *
 * ضَع هذا الملف في مجلد: public/pcm-processor.js
 */

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.bufferSize = options?.processorOptions?.bufferSize ?? 4096;
    this.buffer = new Float32Array(this.bufferSize);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];
    let readIdx = 0;

    while (readIdx < channel.length) {
      const remaining = this.bufferSize - this.offset;
      const toCopy = Math.min(remaining, channel.length - readIdx);

      this.buffer.set(channel.subarray(readIdx, readIdx + toCopy), this.offset);
      this.offset += toCopy;
      readIdx += toCopy;

      if (this.offset >= this.bufferSize) {
        const chunk = this.buffer;
        this.port.postMessage(chunk, [chunk.buffer]);
        this.buffer = new Float32Array(this.bufferSize);
        this.offset = 0;
      }
    }

    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
