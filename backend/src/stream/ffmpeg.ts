import { spawn } from 'node:child_process';

export interface ProbeResult {
  duration: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
}

export function probe(url: string): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const p = spawn('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', url], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let out = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 60_000);
    p.stdout.on('data', (c: Buffer) => (out += c.toString()));
    p.on('close', () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out) as {
          format?: { duration?: string };
          streams?: { codec_type?: string; codec_name?: string }[];
        };
        const d = Number(j.format?.duration);
        resolve({
          duration: Number.isFinite(d) ? d : null,
          videoCodec: j.streams?.find((s) => s.codec_type === 'video')?.codec_name ?? null,
          audioCodec: j.streams?.find((s) => s.codec_type === 'audio')?.codec_name ?? null,
        });
      } catch {
        resolve({ duration: null, videoCodec: null, audioCodec: null });
      }
    });
  });
}

/**
 * ffmpeg arguments that turn any input into fragmented MP4 (H.264 + AAC) on stdout, so the
 * browser can start playing immediately. Streams already in those codecs are copied, not re-encoded.
 */
export function transcodeArgs(url: string, info: ProbeResult, startSeconds: number): string[] {
  return [
    '-hide_banner',
    '-loglevel', 'error',
    ...(startSeconds > 0 ? ['-ss', String(startSeconds)] : []),
    '-i', url,
    '-map', '0:v:0',
    '-map', '0:a:0?',
    ...(info.videoCodec === 'h264' ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p']),
    ...(info.audioCodec === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k', '-ac', '2']),
    '-sn',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-f', 'mp4',
    'pipe:1',
  ];
}
