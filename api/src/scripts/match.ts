import { matchTrack } from "../musicbrainz/match";

const [title, artist] = process.argv.slice(2);

if (!title || !artist) {
    console.log('Usage: npm run match -- "Song title" "Artist"');
    process.exit(1);
}

const started = performance.now();
const result = await matchTrack({ title, artist });
const ms = Math.round(performance.now() - started);

console.log(result ?? "No match found.");
// The first search includes connecting, so it will be slower.
// Later searches are quicker.
console.log(`Matched in ${ms} ms`);