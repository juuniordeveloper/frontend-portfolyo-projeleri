/**
 * Puts picture and sound together: node finish.mjs [film…] [--sound]
 * --sound keeps the films already in out/ and only changes what is heard (and the cover).
 * Needs the frames (npm run frames) and Python with numpy, scipy and soundfile for the score.
 *
 * out/dokum-<film>-9x16.mp4   Reels, Stories, TikTok, Shorts
 * out/dokum-<film>-4x5.mp4    Instagram, Facebook and LinkedIn feeds
 * out/dokum-<film>-kapak.jpg  cover
 */
import { execFileSync, spawnSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const built = (name) => path.join(here, ".build", name);
const out = (name) => path.join(here, "out", name);
const run = (command, args) => execFileSync(command, args, { cwd: here, stdio: ["ignore", "inherit", "inherit"] });
const COVER = { kareler: 7.4, formul: 4.6, toplanti: 2.3 };

const soundOnly = process.argv.includes("--sound");
const chosen = process.argv.slice(2).filter((word) => !word.startsWith("--"));

/** Loudness in LUFS after the given filters. */
function loudness(file, filters) {
  const { stderr } = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", [...filters, "ebur128"].join(","), "-f", "null", "-"], { encoding: "utf8" });
  return Number(/I:\s+(-?[\d.]+) LUFS/.exec(stderr.slice(stderr.lastIndexOf("Summary:")))[1]);
}

/**
 * One fixed gain to -14 LUFS, then a limiter that only touches the few peaks above -2.5 dB. It works at four
 * times the rate to catch peaks between samples. (loudnorm would ride the volume and undo the quiet moments.)
 */
function level(file) {
  const chain = (gain) => [`volume=${gain.toFixed(2)}dB`, "aresample=192000", "alimiter=limit=-2.5dB:attack=2:release=60:level=disabled:latency=1", "aresample=48000"];
  let gain = -14 - loudness(file, []);
  gain += -14 - loudness(file, chain(gain));
  return chain(gain).join(",");
}

/** From a clean still, not from the film: no motion blur, and the colours stay exact. */
function cover(film) {
  const still = out(`${film}-${COVER[film]}.png`);
  run("node", ["render.mjs", film, "--still", String(COVER[film])]);
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", still, "-pix_fmt", "yuvj444p", "-q:v", "2", "-update", "1", out(`dokum-${film}-kapak.jpg`)]);
  rmSync(still);
}

for (const film of chosen.length ? chosen : Object.keys(COVER)) {
  run("node", ["render.mjs", film, "--cues"]);
  run("python3", ["audio/score.py", film]);

  const sound = level(built(`${film}.wav`));

  const colour = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
  // The default coder overshoots by up to 5 dB on the noise of racing paper; "fast" at a high rate does not.
  const heard = ["-c:a", "aac", "-aac_coder", "fast", "-b:a", "384k", "-ar", "48000", "-movflags", "+faststart", "-map_metadata", "-1"];
  const encode = ["-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-pix_fmt", "yuv420p", ...colour, ...heard];
  const write = (inputs, filter, name) =>
    run("ffmpeg", ["-y", "-loglevel", "error", ...inputs.flatMap((input) => ["-i", input]), "-filter_complex", `${filter};[${inputs.length - 1}:a]${sound}[a]`, "-map", "[v]", "-map", "[a]", ...encode, "-shortest", out(name)]);

  if (soundOnly) {
    for (const shape of ["9x16", "4x5"]) {
      const name = out(`dokum-${film}-${shape}.mp4`);
      const next = out(`next-${film}-${shape}.mp4`);
      run("ffmpeg", ["-y", "-loglevel", "error", "-i", name, "-i", built(`${film}.wav`), "-filter_complex", `[1:a]${sound}[a]`, "-map", "0:v", "-map", "[a]", "-c:v", "copy", ...heard, next]);
      renameSync(next, name);
    }
    cover(film);
    console.log(`${film}: new sound`);
    continue;
  }

  write([built(`${film}.mkv`), built(`${film}.wav`)], "[0:v]null[v]", `dokum-${film}-9x16.mp4`);
  const crop = "crop=1080:1350:0:190";
  if (film === "formul") {
    write([built("formul.mkv"), built("formul-feed.mkv"), built("formul.wav")],
      `[0:v]${crop},split[x][y];[x]trim=end_frame=180,setpts=PTS-STARTPTS[p];[1:v]crop=1080:1350:0:200[q];[y]trim=start_frame=240,setpts=PTS-STARTPTS[r];[p][q][r]concat=n=3:v=1[v]`, `dokum-${film}-4x5.mp4`);
  } else write([built(`${film}.mkv`), built(`${film}.wav`)], `[0:v]${crop}[v]`, `dokum-${film}-4x5.mp4`);
  cover(film);
  console.log(`${film}: done`);
}
