// Drops posted as short videos (PRODUCT_MODEL §6): renders three motion-design promos with
// ffmpeg (no camera, no real people on camera, no AI): the owner's official image, the ask in
// kinetic type, "You make" and "Winner gets". Uploads them to the public `drop-video` bucket and
// sets drops.cover to the video. Artists' music is never baked in: their covers use
// sound = 'track', so the app plays the Drop's official excerpt (config.audio, private
// `event-media` bucket) under the muted clip. The festival promo carries an original
// procedural beat made here by ffmpeg.
//
//   node scripts/seed/video-covers.mjs [--env <file>] [--dry]
//
// Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY (from --env, else .env.local).
// Images: media/brand/avatars/<handle>.webp next to the repo (MEDIA_DIR overrides); a designed
// mark in the owner's palette is used when one is missing. Fonts: Impact and Segoe UI Bold
// (FONT_DIR overrides C:/Windows/Fonts). Idempotent: the same inputs give the same object keys.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const envFile = args.includes("--env") ? args[args.indexOf("--env") + 1] : path.join(root, ".env.local");
const dry = args.includes("--dry");
const VERSION = "v2";

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const env = { ...readEnv(envFile), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const secret = env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are needed (--env <file>).");
  process.exit(1);
}
const sb = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const MEDIA_DIR = env.MEDIA_DIR ?? path.resolve(root, "..", "..", "media", "brand", "avatars");
const FONT_DIR = env.FONT_DIR ?? "C:/Windows/Fonts";
const W = 720, H = 1280, FPS = 30, SECONDS = 20;

/**
 * Layout keeps everything between y 100 and 690 of 1280: in the feed the tabs cover the top and
 * the Drop's overlay (owner, ask, chips, CTA) covers the bottom 45 %.
 *
 * The three promos. `find` picks the seeded Drop; `phases` are the kinetic lines (≤ 11 chars a
 * line in Impact at 104 px fits 600 px). Text is our own concept copy, never lyrics.
 */
const PROMOS = [
  {
    handle: "carlasdreams", type: "line", bpm: 124, sound: "track", shape: "circle",
    find: (d) => /secrete/i.test(d.config?.audio?.path ?? "") || /secrete/i.test(d.title),
    colors: { a: "0x14141F", b: "0x7B2CBF", c: "0x2A1450", ink: "0xF1E9FF", accent: "0xE0AAFF" },
    phases: (d) => [
      { label: "CARLA'S DREAMS ASKS", lines: ["WRITE YOUR", "LINE OVER", "„SECRETE”"], accent: 2 },
      { label: "YOU MAKE", lines: ["ONE LINE", `~${d.config?.target_syllables ?? 10} SYLLABLES`], accent: 1 },
      { label: "THE WINNER GETS", lines: ["CREDIT", "IN THE CLIP"], accent: 1 },
    ],
  },
  {
    handle: "irinarimes", type: "line", bpm: 170, sound: "track", shape: "circle",
    find: (d) => /beau/i.test(d.config?.audio?.path ?? "") || /beau/i.test(d.title),
    colors: { a: "0x1D3557", b: "0xE76F51", c: "0x0B1A2E", ink: "0xF1FAEE", accent: "0xF4A261" },
    phases: (d) => [
      { label: "IRINA RIMES ASKS", lines: ["WRITE YOUR", "LINE OVER", "„BEAU”"], accent: 2 },
      { label: "YOU MAKE", lines: ["ONE LINE", `~${d.config?.target_syllables ?? 9} SYLLABLES`], accent: 1 },
      { label: "THE WINNER GETS", lines: ["CREDIT", "IN THE CLIP"], accent: 1 },
    ],
  },
  {
    handle: "beachplease", type: "lineup", bpm: 124, sound: "original", shape: "rounded",
    find: (d) => d.status === "live" && /sunday|closes/i.test(d.title),
    colors: { a: "0xFF3D7F", b: "0xFFD23F", c: "0x111111", ink: "0xFFFFFF", accent: "0xFFD23F" },
    phases: () => [
      { label: "BEACH, PLEASE! ASKS", lines: ["WHO CLOSES", "SUNDAY", "NIGHT?"], accent: 2 },
      { label: "YOU MAKE", lines: ["THE PICK", "+ THE POSTER"], accent: 0 },
      { label: "THE WINNER GETS", lines: ["2 PASSES", "FOR 2027"], accent: 0 },
    ],
  },
];

const uuidFrom = (seed) => {
  const h = crypto.createHash("sha1").update(seed).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** A fade-and-rise expression pair for a line visible between s and e (seconds). */
function anim(s0, e0) {
  const s = Math.round(s0 * 1000) / 1000, e = Math.round(e0 * 1000) / 1000;
  const alpha = `if(lt(t,${s}),0,if(lt(t,${s + 0.3}),(t-${s})/0.3,if(lt(t,${e - 0.3}),1,if(lt(t,${e}),(${e}-t)/0.3,0))))`;
  const rise = `48*pow(1-min(1,max(0,(t-${s})/0.35)),2)`;
  return { alpha, rise };
}

function render(promo, drop, dir) {
  const beat = 60 / promo.bpm;
  const bar = beat * 4;
  // Copy fonts and the image in: ffmpeg filter paths stay relative (no drive-letter escaping).
  fs.copyFileSync(path.join(FONT_DIR, "impact.ttf"), path.join(dir, "big.ttf"));
  fs.copyFileSync(path.join(FONT_DIR, "segoeuib.ttf"), path.join(dir, "small.ttf"));
  const image = path.join(MEDIA_DIR, `${promo.handle}.webp`);
  const hasImage = fs.existsSync(image);
  if (hasImage) fs.copyFileSync(image, path.join(dir, "face.webp"));

  const texts = [];
  const text = (value) => { const f = `t${texts.length}.txt`; fs.writeFileSync(path.join(dir, f), value); texts.push(f); return f; };
  const draw = [];
  const phases = promo.phases(drop);
  // Phase timing on the bar grid: A from bar 0, B and C share the rest.
  const ends = [Math.round(7 / bar) * bar, Math.round(13.5 / bar) * bar, SECONDS];
  phases.forEach((phase, p) => {
    const start = p === 0 ? 0.6 : ends[p - 1];
    const end = ends[p];
    const labelAnim = anim(start, end);
    draw.push(`drawtext=fontfile=small.ttf:textfile=${text(phase.label)}:fontsize=34:fontcolor=${promo.colors.ink}:x=(w-text_w)/2:y='372+${labelAnim.rise}':alpha='${labelAnim.alpha}'`);
    phase.lines.forEach((line, i) => {
      const s = start + beat * (i + 1);
      const a = anim(s, end);
      const color = i === phase.accent ? promo.colors.accent : promo.colors.ink;
      draw.push(`drawtext=fontfile=big.ttf:textfile=${text(line)}:fontsize=88:fontcolor=${color}:x=(w-text_w)/2:y='${416 + i * 90}+${a.rise}':alpha='${a.alpha}':shadowcolor=black@0.35:shadowx=0:shadowy=4`);
    });
  });
  draw.push(`drawtext=fontfile=small.ttf:textfile=${text("DEMO CONCEPT · ON DROPS")}:fontsize=24:fontcolor=${promo.colors.ink}@0.85:x=(w-text_w)/2:y=112`);

  // The owner's image (or their designed mark): pulses on the beat, masked to a circle or a
  // rounded square, with a soft ring.
  const size = 200;
  const mask = promo.shape === "circle"
    ? `if(lt(hypot(X-W/2,Y-H/2),W/2-1),255,0)`
    : `if(lt(hypot(max(abs(X-W/2)-(W/2-44),0),max(abs(Y-H/2)-(H/2-44),0)),44),255,0)`;
  // Masked once to a PNG (geq per frame would be slow), then looped.
  const still = hasImage
    ? `scale=${size}:${size},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${mask}'`
    : `format=rgba,geq=r='255*(X/W)':g='61':b='127':a='${mask}'`;
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
    ...(hasImage ? ["-i", "face.webp"] : ["-f", "lavfi", "-i", `color=c=${promo.colors.c}:s=${size}x${size}:d=1`]),
    "-frames:v", "1", "-vf", still, "face.png"], { cwd: dir, stdio: "inherit" });
  const face = `[1:v]format=rgba[face]`;
  const pulse = `${size}+14*exp(-7*mod(t,${beat.toFixed(4)}))`;

  const filter = [
    `[0:v]format=yuv420p,vignette=angle=0.6[bg]`,
    face,
    `[face]scale=w='${pulse}':h='${pulse}':eval=frame,fade=t=in:st=0.1:d=0.6:alpha=1[facep]`,
    `[bg][facep]overlay=x=(W-w)/2:y=150-(h-${size})/2:eval=frame:format=auto,${draw.join(",")},format=yuv420p[v]`,
  ].join(";");

  const inputs = ["-f", "lavfi", "-i", `gradients=s=${W}x${H}:r=${FPS}:d=${SECONDS}:c0=${promo.colors.a}:c1=${promo.colors.b}:c2=${promo.colors.c}:nb_colors=3:speed=0.012:type=linear:seed=7`];
  inputs.push("-loop", "1", "-framerate", String(FPS), "-t", String(SECONDS), "-i", "face.png");
  const audio = [];
  if (promo.sound === "original") {
    // An original four-on-the-floor loop: kick, off-beat hats and a sub line (A F C G).
    const b = beat.toFixed(5), br = bar.toFixed(5);
    const k = `sin(2*PI*(45*mod(t,${b})+6*(1-exp(-25*mod(t,${b})))))*exp(-5*mod(t,${b}))`;
    const hat = `(random(0)*2-1)*0.22*exp(-70*mod(t+${(beat / 2).toFixed(5)},${b}))`;
    const f = `if(eq(mod(floor(t/${br}),4),0),55,if(eq(mod(floor(t/${br}),4),1),43.65,if(eq(mod(floor(t/${br}),4),2),65.41,49)))`;
    const bass = `0.32*sin(2*PI*${f}*t)*(0.35+0.65*exp(-9*mod(t+${(beat / 2).toFixed(5)},${b})))`;
    inputs.push("-f", "lavfi", "-i", `aevalsrc=exprs='0.8*(${k})+${hat}+${bass}':s=44100:d=${SECONDS}`);
    audio.push("-map", "2:a", "-af", "alimiter=limit=0.9,afade=t=in:d=0.2,afade=t=out:st=19.4:d=0.6,aformat=channel_layouts=stereo", "-c:a", "aac", "-b:a", "128k");
  }
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs,
    "-filter_complex", filter, "-map", "[v]", ...audio,
    "-t", String(SECONDS), "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-maxrate", "2500k", "-bufsize", "5000k",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", "promo.mp4"], { cwd: dir, stdio: "inherit" });
  // The poster: phase A complete (the ask on screen).
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", (0.6 + beat * 4 + 0.4).toFixed(2), "-i", "promo.mp4", "-frames:v", "1", "-q:v", "3", "poster.jpg"], { cwd: dir, stdio: "inherit" });
  return { video: path.join(dir, "promo.mp4"), poster: path.join(dir, "poster.jpg"), hasImage };
}

for (const promo of PROMOS) {
  const { data: owner } = await sb.from("profiles").select("id, handle").eq("handle", promo.handle).maybeSingle();
  if (!owner) { console.log(`skip ${promo.handle}: no account`); continue; }
  const { data: drops } = await sb.from("drops").select("id, title, type, status, config, cover").eq("owner_id", owner.id).eq("type", promo.type);
  const drop = (drops ?? []).find(promo.find);
  if (!drop) { console.log(`skip ${promo.handle}: no matching Drop`); continue; }

  const id = uuidFrom(`${drop.id}:${VERSION}:${JSON.stringify(promo.phases(drop))}`);
  const videoPath = `${owner.id}/${id}.mp4`;
  const posterPath = `${owner.id}/${id}.jpg`;
  const bucket = sb.storage.from("drop-video");
  // Same inputs, same keys: skip the render when both files are already there.
  const { data: existing } = await bucket.list(owner.id, { search: id });
  const have = new Set((existing ?? []).map((f) => f.name));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `drop-video-${promo.handle}-`));
  if (have.has(`${id}.mp4`) && have.has(`${id}.jpg`) && !dry) {
    console.log(`${promo.handle}: "${drop.title}" → ${videoPath} (already uploaded)`);
  } else {
    const out = render(promo, drop, dir);
    const mb = (fs.statSync(out.video).size / 1048576).toFixed(1);
    console.log(`${promo.handle}: "${drop.title}" → ${videoPath} (${mb} MB${out.hasImage ? "" : ", designed mark"})`);
    if (dry) { console.log(`  dry run: files in ${dir}`); continue; }
    for (const [key, file, type] of [[videoPath, out.video, "video/mp4"], [posterPath, out.poster, "image/jpeg"]]) {
      const { error } = await bucket.upload(key, fs.readFileSync(file), { contentType: type, upsert: true, cacheControl: "86400" });
      if (error) throw new Error(`upload ${key}: ${error.message}`);
    }
  }
  // Our own motion graphics, reviewed by the team that made them: recorded as checked.
  const { error: checkError } = await sb.from("video_checks").upsert(
    { bucket: "drop-video", path: videoPath, user_id: owner.id, poster_path: posterPath, status: "ok", source: "seed", checked_at: new Date().toISOString() },
    { onConflict: "bucket,path" });
  if (checkError) throw new Error(`video_checks: ${checkError.message}`);
  const cover = {
    ...(drop.cover ?? {}),
    kind: "video", video_path: videoPath, poster_path: posterPath, duration_s: SECONDS, start_s: 0, sound: promo.sound,
  };
  const { data: saved, error } = await sb.from("drops").update({ cover }).eq("id", drop.id).select("cover").single();
  if (error) throw new Error(`drops.cover: ${error.message}`);
  console.log(`  cover set, cleared = ${saved.cover.cleared}`);
  fs.rmSync(dir, { recursive: true, force: true });
}
