// Prepares web-ready videos in public/videos/ and poster images in public/images/
// from image-masters/. Masters are only read, never written.
//
// A master that is already H.264 + AAC MP4 with its index ("moov") at the start
// is copied byte for byte: re-encoding would only lose quality. Otherwise it is
// remuxed (index moved, streams copied) or, for other codecs, re-encoded.
//
// Needs ffmpeg and ffprobe on PATH, or set FFMPEG and FFPROBE to their paths.
// Usage: node scripts/media/prepare-videos.js   (see docs/IMAGE_ASSET_MANIFEST.md)
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, openSync, readSync, closeSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const FFPROBE = process.env.FFPROBE ?? 'ffprobe'
const MASTERS = 'image-masters'
const VIDEOS = join('public', 'videos')
const IMAGES = join('public', 'images')

// [master base name, poster time in seconds: an appetising frame, caption-free where one exists]
const videos = [
  ['ewa-agoyin-preparation-guide', 48.3],
  ['agoyin-sauce-special-product-demo', 59.9],
]

/** True when the first top-level atoms put "moov" before "mdat" (progressive playback). */
function moovFirst(file) {
  const fd = openSync(file, 'r')
  const head = Buffer.alloc(16)
  let offset = 0
  try {
    for (;;) {
      if (readSync(fd, head, 0, 16, offset) < 8) return false
      const type = head.toString('latin1', 4, 8)
      if (type === 'moov') return true
      if (type === 'mdat') return false
      const size32 = head.readUInt32BE(0)
      const size = size32 === 1 ? Number(head.readBigUInt64BE(8)) : size32
      if (size < 8) return false
      offset += size
    }
  } finally {
    closeSync(fd)
  }
}

function probe(file) {
  const out = execFileSync(FFPROBE, [
    '-v',
    'error',
    '-show_streams',
    '-show_format',
    '-of',
    'json',
    file,
  ])
  return JSON.parse(out.toString())
}

mkdirSync(VIDEOS, { recursive: true })

for (const [base, posterAt] of videos) {
  const src = join(MASTERS, `${base}.mp4`)
  const dest = join(VIDEOS, `${base}.mp4`)
  const info = probe(src)
  const video = info.streams.find((s) => s.codec_type === 'video')
  const audio = info.streams.find((s) => s.codec_type === 'audio')
  const webCodecs = video?.codec_name === 'h264' && (!audio || audio.codec_name === 'aac')

  let action
  if (webCodecs && moovFirst(src)) {
    copyFileSync(src, dest)
    action = 'copied unchanged (already H.264/AAC with fast start)'
  } else if (webCodecs) {
    execFileSync(FFMPEG, [
      '-v',
      'error',
      '-y',
      '-i',
      src,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      dest,
    ])
    action = 'remuxed for fast start (streams copied)'
  } else {
    execFileSync(FFMPEG, [
      '-v',
      'error',
      '-y',
      '-i',
      src,
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      dest,
    ])
    action = 're-encoded to H.264/AAC'
  }

  // Poster at the video's own size, so the player doesn't shift when playback starts.
  const frame = execFileSync(
    FFMPEG,
    [
      '-v',
      'error',
      '-ss',
      String(posterAt),
      '-i',
      src,
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-c:v',
      'png',
      '-',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  )
  const poster = await sharp(frame).webp({ quality: 82, effort: 6 }).toBuffer()
  writeFileSync(join(IMAGES, `${base}-poster.webp`), poster)

  console.log(
    `${base}.mp4: ${video?.width}x${video?.height}, ${Number(info.format.duration).toFixed(1)} s, ${action}`,
  )
  console.log(
    `${base}-poster.webp: ${Math.round(poster.length / 1024)} KB (frame at ${posterAt} s)`,
  )
}
